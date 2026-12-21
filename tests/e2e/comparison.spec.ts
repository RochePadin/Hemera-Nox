import { auth } from "../../src/server/auth";
import { expect, type Page } from "@playwright/test";
import { writeCatalog } from "../../src/server/modules/catalog/writes";
import { test as base, register } from "./shop";
import { captureLayouts } from "./visual";

const test = base.extend<{ selection: { irisId: string; goldId: string } }>({
  selection: async ({ shop }, runTest) => {
    const { operator } = shop;
    const { notes } = await shop.catalog(operator, { price: 290000 });
    const iris = await shop.catalog(operator, { secondStock: 2 });
    const gold = await shop.catalog(operator);
    await writeCatalog(
      operator,
      "PATCH",
      "fragrances",
      iris.fragranceId,
      undefined,
      {
        name: "Iris Mist",
        imageKey: "violet",
        occasions: ["WORK"],
        moods: ["BRIGHT"],
        notes: { top: notes.heart, heart: notes.top, base: notes.base },
      },
    );
    await writeCatalog(
      operator,
      "PATCH",
      "fragrances",
      gold.fragranceId,
      undefined,
      {
        name: "Golden Dusk",
        family: "AMBER",
        imageKey: "amber",
        intensity: "BOLD",
      },
    );
    await runTest({ irisId: iris.fragranceId, goldId: gold.fragranceId });
  },
});

async function comparePair(page: Page, pearlId: string, irisId: string) {
  const cart = page.waitForResponse("**/api/v1/cart");
  await page.goto("/compare");
  expect((await cart).status()).toBe(200);
  const picker = page.getByLabel("Add fragrance");
  await picker.selectOption(pearlId);
  await picker.selectOption(irisId);
  const pearl = page.getByRole("region", { name: "Pearl Evening" });
  const iris = page.getByRole("region", { name: "Iris Mist" });
  const addBoth = async () => {
    await pearl.getByRole("button", { name: "Add to cart" }).click();
    await expect(pearl.getByRole("button", { name: /Saving/ })).toBeDisabled();
    await iris.getByRole("button", { name: "Add to cart" }).click();
    await expect(iris.getByRole("button", { name: /Waiting/ })).toBeDisabled();
  };
  const duringSave = async (check: () => Promise<void>) => {
    const release = Promise.withResolvers<boolean>();
    let writes = 0;
    await page.route(
      "**/api/v1/cart/items/*",
      async (route) => {
        writes++;
        if (await release.promise) await route.continue();
        else await route.abort();
      },
      { times: 2 },
    );
    let send = false;
    try {
      await addBoth();
      await check();
      expect(writes).toBe(1);
      send = true;
    } finally {
      release.resolve(send);
    }
  };
  return { pearl, iris, addBoth, duringSave };
}

test("two quick guest adds keep the original sizes through navigation and reload", async ({
  page,
  shop,
  selection: { irisId },
}) => {
  const { iris, duringSave } = await comparePair(
    page,
    shop.fragranceId,
    irisId,
  );
  await page.setViewportSize({ width: 360, height: 820 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await duringSave(async () => {
    await expect(iris.getByRole("status").getByText(/Waiting/)).toBeVisible();
    await captureLayouts(page, "Comparison waiting for the first cart save");
    await iris
      .getByRole("combobox", { name: /Size/ })
      .selectOption({ label: "50 ml · EDP" });
    await page.getByRole("link", { name: "Cart", exact: true }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Iris Mist" }),
    ).toContainText("30 ml");
  });
  await expect(page.getByRole("link", { name: "Cart (2)" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(/Quantity for/)).toHaveCount(2);
  await expect(
    page.locator(".cart-line").filter({ hasText: "Iris Mist" }),
  ).toContainText("30 ml");
});

test("sign-in waits for both guest adds and merges them once before customer edits", async ({
  page,
  shop,
  selection: { irisId },
}) => {
  const email = shop.email(),
    password = crypto.randomUUID();
  await auth().api.signUpEmail({ body: { name: "Buyer", email, password } });
  const { pearl, duringSave } = await comparePair(
    page,
    shop.fragranceId,
    irisId,
  );
  const signIn = page.getByRole("button", { name: "Sign in", exact: true });
  let authRequests = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/auth/sign-in/email")) authRequests++;
  });
  await duringSave(async () => {
    await pearl.getByRole("link", { name: "Sign in to save" }).click();
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await expect(signIn).toBeDisabled();
    await page.getByLabel("Password", { exact: true }).press("Enter");
    await expect(signIn).toBeDisabled();
    expect(authRequests).toBe(0);
  });
  const merge = page.waitForResponse("**/api/v1/cart/merge");
  await signIn.click();
  expect((await merge).ok()).toBe(true);
  expect(authRequests).toBe(1);
  await expect(page).toHaveURL(/\/compare$/);
  await expect(page.getByRole("link", { name: "Cart (2)" })).toBeVisible();
  await duringSave(async () => {
    await page.getByRole("link", { name: "Cart (2)" }).click();
    await expect(
      page.getByRole("button", { name: "Clear cart" }),
    ).toBeDisabled();
    await expect(page.getByLabel(/Quantity for/).first()).toBeDisabled();
    await expect(
      page.getByRole("button", { name: /Remove / }).first(),
    ).toBeDisabled();
    await expect(page.getByRole("link", { name: "Checkout" })).toHaveCount(0);
    await captureLayouts(page, "Cart with two pending adds");
  });
  await expect(page.getByRole("link", { name: "Cart (4)" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(/Quantity for/).first()).toHaveValue("2");
  await expect(page.getByLabel(/Quantity for/).last()).toHaveValue("2");
});

test("returning to Compare during sign-in keeps new edits on hold until merge", async ({
  page,
  shop,
  selection: { irisId },
}) => {
  const email = shop.email(),
    password = crypto.randomUUID();
  await auth().api.signUpEmail({ body: { name: "Buyer", email, password } });
  const { pearl } = await comparePair(page, shop.fragranceId, irisId);
  await pearl.getByRole("link", { name: "Sign in to save" }).click();
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  const authGate = Promise.withResolvers<void>();
  const mergeGate = Promise.withResolvers<void>();
  await page.route("**/api/auth/sign-in/email", async (route) => {
    await authGate.promise;
    await route.continue();
  });
  await page.route("**/api/v1/cart/merge", async (route) => {
    await mergeGate.promise;
    await route.continue();
  });
  const signingIn = page.waitForRequest("**/api/auth/sign-in/email");
  const add = pearl.getByRole("button", { name: "Add to cart" });
  try {
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await signingIn;
    await page.goBack();
    await expect(add).toBeDisabled();
    const merging = page.waitForRequest("**/api/v1/cart/merge");
    authGate.resolve();
    await merging;
    await expect(add).toBeDisabled();
  } finally {
    authGate.resolve();
    mergeGate.resolve();
  }
  await expect(
    pearl.getByRole("button", { name: "Save to wishlist" }),
  ).toBeVisible();
  await expect(add).toBeEnabled();
});

test("sign-in returns to cart review after an uncertain edit on the way to checkout", async ({
  page,
  shop,
  selection: { irisId },
}) => {
  const email = shop.email(),
    password = crypto.randomUUID();
  await auth().api.signUpEmail({ body: { name: "Buyer", email, password } });
  const { pearl } = await comparePair(page, shop.fragranceId, irisId);
  await pearl.getByRole("button", { name: "Add to cart" }).click();
  await pearl.getByRole("link", { name: "View cart" }).click();
  await page.getByRole("link", { name: "Sign in to checkout" }).click();
  await page.getByLabel("Email address").waitFor();
  await page.getByRole("link", { name: "Cart (1)" }).click();
  await page.route("**/api/v1/cart/items/*", (route) => route.abort(), {
    times: 1,
  });
  await page.getByLabel(/Quantity for/).selectOption("2");
  await expect(
    page.getByRole("alert").filter({ hasText: /unconfirmed/ }),
  ).toBeVisible();
  await expect(page.getByLabel(/Quantity for/)).toHaveValue("1");
  await page.goBack();
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(page.getByLabel(/Quantity for/)).toHaveValue("1");
  await page.getByRole("link", { name: "Checkout", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Delivery address" }),
  ).toBeVisible();
});

test("sign-out in another tab drops the waiting add before the guest cart loads", async ({
  page,
  shop,
  baseURL,
  selection: { irisId },
}) => {
  await register(page, baseURL, shop.email(), "CUSTOMER");
  const { addBoth } = await comparePair(page, shop.fragranceId, irisId);
  const other = await page.context().newPage();
  await other.goto("/cart");
  const committed = Promise.withResolvers<number>();
  const release = Promise.withResolvers<void>();
  let writes = 0;
  await page.route("**/api/v1/cart/items/*", async (route) => {
    writes++;
    if (writes > 1) return route.abort();
    const response = await route.fetch();
    committed.resolve(response.status());
    await release.promise;
    await route.fulfill({ response });
  });
  try {
    await addBoth();
    expect(await committed.promise).toBe(200);
    await other.getByRole("button", { name: "Sign out" }).click();
    await expect(
      page.getByRole("link", { name: "Sign in", exact: true }),
    ).toBeVisible();
  } finally {
    release.resolve();
    await other.close();
  }
  await page.getByRole("link", { name: "Cart", exact: true }).click();
  await expect(page.getByText("Your cart is empty.")).toBeVisible();
  expect(writes).toBe(1);
});

test("an unconfirmed add and a failed cart refresh require manual recovery", async ({
  page,
  shop,
  baseURL,
  selection: { irisId },
}) => {
  await register(page, baseURL, shop.email(), "CUSTOMER");
  const { pearl, iris, addBoth } = await comparePair(
    page,
    shop.fragranceId,
    irisId,
  );
  const release = Promise.withResolvers<void>();
  await page.route(
    "**/api/v1/cart/items/*",
    async (route) => {
      const response = await route.fetch();
      await release.promise;
      await route.fulfill({ response, json: { data: {} } });
    },
    { times: 1 },
  );
  try {
    await addBoth();
    await page.route("**/api/v1/cart", (route) => route.abort(), { times: 1 });
  } finally {
    release.resolve();
  }
  const alert = page.getByRole("alert").filter({ hasText: "unconfirmed" });
  await expect(alert).toContainText(/Pearl Evening.*unconfirmed/i);
  await expect(alert).toContainText(/Iris Mist.*not sent/i);
  const retry = iris.getByRole("button", { name: "Add to cart" });
  await expect(retry).toBeDisabled();
  await captureLayouts(page, "Unconfirmed cart edit");
  await page.getByRole("button", { name: "Refresh cart" }).click();
  await expect(pearl).toContainText("1 in your cart");
  await expect(retry).toBeEnabled();
  await expect(page.getByRole("link", { name: "Cart (1)" })).toBeVisible();
  await retry.click();
  await expect(page.getByRole("link", { name: "Cart (2)" })).toBeVisible();
});

test("compare fragrances from the shelf, product and Finder, then shop the chosen sizes", async ({
  page,
  shop,
  baseURL,
  selection: { irisId, goldId },
}) => {
  const { operator } = shop;
  await page.setViewportSize({ width: 360, height: 820 });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/fragrances?sizeMl=30");
  await expect(button("Compare Pearl Evening")).toBeEnabled();
  await page.evaluate(() => document.fonts.ready);
  const covered = await page.locator(".compare-card").evaluateAll(
    (cards) =>
      cards.filter((card) => {
        const image = card.querySelector(".portrait")?.getBoundingClientRect();
        const title = card.querySelector("h2")?.getBoundingClientRect();
        return !image || !title || image.bottom > title.top;
      }).length,
  );
  expect(covered, "Mobile portraits leave fragrance names visible").toBe(0);
  await captureLayouts(page, "Comparison on the shelf");
  await button("Compare Pearl Evening").press("Enter");
  await button("Collapse comparison").click();
  await button("Expand comparison").click();
  await button("Remove Pearl Evening").click();
  await expect(page.getByRole("link", { name: "Compare (1)" })).toHaveCount(0);
  await button("Compare Pearl Evening").click();
  await page.goto("/fragrances/" + irisId);
  await button("Compare Iris Mist").click();
  await page.getByRole("link", { name: "Fragrance Finder" }).click();
  for (let i = 0; i < 4; i++) await button("Next").click();
  await button("Find my fragrances").click();
  await button("Compare Golden Dusk").click();
  await captureLayouts(page, "Comparison tray", false);
  await page.getByRole("link", { name: "Compare (3)" }).click();
  const pearl = page.getByRole("region", { name: "Pearl Evening" });
  const size = pearl.getByRole("combobox", { name: /Size/ });
  await expect(size).toHaveValue(shop.secondVariantId.toUpperCase());
  await expect(pearl.getByRole("button", { name: "Sold out" })).toBeDisabled();
  await expect(pearl).toContainText("₱1,900.00");
  await expect(size.locator("option:checked")).toHaveText("30 ml · EDP");
  const profile = page.getByRole("group", { name: "Pearl Evening notes" });
  await button("Shared").click();
  await expect(profile).toContainText("Jasmine");
  await button("Unique").click();
  await expect(profile).not.toContainText("Jasmine");
  await button("All notes").click();
  await page.getByLabel("Occasion", { exact: true }).selectOption("WORK");
  await expect(
    page.getByRole("status").filter({ hasText: "Iris Mist" }),
  ).toContainText("work");
  await captureLayouts(page, "Compare three fragrances");
  await size.selectOption(shop.variantId.toUpperCase());
  await page.reload();
  await expect(size).toHaveValue(shop.variantId.toUpperCase());
  await expect(pearl).toContainText("₱2,900.00");
  await pearl.getByRole("button", { name: "Add to cart" }).click();
  await expect(pearl).toContainText("1 in your cart");
  await expect(
    pearl.getByRole("link", { name: "Sign in to save" }),
  ).toHaveAttribute("href", /next=%2Fcompare/);
  await register(page, baseURL, shop.email(), "CUSTOMER");
  await page.reload();
  await pearl.getByRole("button", { name: "Save to wishlist" }).click();
  await expect(
    pearl.getByRole("button", { name: "Remove from wishlist" }),
  ).toBeVisible();
  await button("Remove Golden Dusk").click();
  await page.getByLabel("Replace Iris Mist").selectOption(goldId);
  await expect(page.getByRole("region", { name: "Iris Mist" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Golden Dusk" })).toBeVisible();
  await writeCatalog(operator, "PATCH", "variants", shop.variantId, undefined, {
    archived: true,
  });
  await page.reload();
  await expect(size).toHaveValue("");
  await expect(pearl).toContainText("Choose a size");
  await expect(pearl.getByRole("button", { name: "Add to cart" })).toHaveCount(
    0,
  );
  await page.getByLabel("Add fragrance").selectOption(irisId);
  await writeCatalog(operator, "PATCH", "fragrances", goldId, undefined, {
    status: "ARCHIVED",
  });
  await page.reload();
  await expect(page.getByRole("region", { name: "Golden Dusk" })).toHaveCount(
    0,
  );
  await expect(page.getByText(/no longer available/i)).toBeVisible();
  await expect(page.getByLabel("Add fragrance")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Which suits you?" }),
  ).toBeVisible();
  await button("Remove Iris Mist").click();
  await expect(
    page.getByRole("heading", { name: "Which suits you?" }),
  ).toHaveCount(0);
  await expect(
    page.getByLabel("Replace unavailable fragrance 1"),
  ).toBeVisible();
  await button("Remove from comparison").click();
  await button("Remove Pearl Evening").click();
  await page.getByLabel("Add fragrance").selectOption(irisId);
  await expect(page.getByRole("region", { name: "Iris Mist" })).toBeVisible();
});

test("comparison ignores corrupt storage and replaces a fourth pick only on request", async ({
  page,
  shop,
}) => {
  await shop.catalog(shop.operator);
  await page.goto("/fragrances");
  await page.evaluate(() => {
    const pick = {
      id: crypto.randomUUID(),
      name: "Duplicate",
      imageKey: "rose",
      sku: "OLD-30",
    };
    sessionStorage.setItem("hn-compare", JSON.stringify([pick, pick]));
  });
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Compare Pearl Evening" }),
  ).toBeEnabled();
  await expect(
    page.getByRole("complementary", { name: "Comparison" }),
  ).toHaveCount(0);
  await page.evaluate(() => {
    sessionStorage.setItem(
      "hn-compare",
      JSON.stringify(
        ["One", "Two", "Three"].map((name) => ({
          id: crypto.randomUUID(),
          name,
          imageKey: "rose",
          sku: "OLD-30",
        })),
      ),
    );
  });
  await page.reload();
  const add = page.getByRole("button", { name: "Compare Pearl Evening" });
  await add.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(add).toBeFocused();
  await expect(add).toHaveAttribute("aria-pressed", "false");
  await add.click();
  await dialog.getByRole("button", { name: "Two", exact: true }).click();
  await expect(add).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Remove Two" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Compare (3)" })).toBeVisible();
  await page.addInitScript(() =>
    Object.defineProperty(window, "sessionStorage", {
      get() {
        throw new Error("Storage disabled");
      },
    }),
  );
  await page.reload();
  await add.click();
  await page.getByRole("link", { name: "Compare (1)" }).click();
  await expect(
    page.getByRole("region", { name: "Pearl Evening" }),
  ).toBeVisible();
});

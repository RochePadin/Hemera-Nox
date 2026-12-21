import { expect } from "@playwright/test";
import { test, register } from "./shop";
import {
  address,
  verifyCommerceDatabase,
  deliver,
  emptySalesPeriod,
} from "../commerce-fixture";
import { writeCatalog } from "../../src/server/modules/catalog/writes";
import { transitionOrder } from "../../src/server/modules/commerce/orders";
import { cartRequest } from "../../src/server/modules/commerce/shopping";
import { eq, inArray } from "drizzle-orm";
import { db } from "../../src/server/db";
import * as t from "../../src/server/db/schema";
import { requests } from "../../src/contracts/api-examples";
import { product, id, images } from "../../src/contracts/catalog";
import { designs } from "../../src/scene/designs";
import { captureLayouts } from "./visual";

test("keeps the payment method across an uncertain retry and inspects failed deliveries", async ({
  page,
  shop,
  baseURL,
}) => {
  const { admin, operator, variantId } = shop;
  await shop.catalog(operator);
  const buyer = await register(page, baseURL, shop.email(), "CUSTOMER");
  await cartRequest(buyer, undefined, "PUT", variantId, 2);
  const external: string[] = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.protocol.startsWith("http") && url.origin !== baseURL)
      external.push(url.origin);
  });
  await page.goto("/checkout");
  for (const [name, value] of Object.entries(address)) {
    if (name !== "country")
      await page.locator('input[name="' + name + '"]').fill(value);
  }
  const submit = page.getByRole("button", { name: "Place simulated order" });
  await expect(submit).toBeDisabled();
  await expect(
    page.locator('input[autocomplete^="cc-"], input[type=password], iframe'),
  ).toHaveCount(0);
  for (const method of [
    "GCash",
    "Maya (formerly PayMaya)",
    "MariBank",
    "UnionBank",
    "BDO",
    "BPI",
  ]) {
    await page.getByRole("radio", { name: method, exact: true }).check();
    await expect(page.getByText(/Simulation only · Hemera Nox/)).toContainText(
      method,
    );
    await expect(page.getByText(/Simulation only · Hemera Nox/)).toContainText(
      "₱6,150.00",
    );
    await expect(
      page.getByText(
        method.startsWith("Maya") || method === "GCash"
          ? "Wallet confirmation"
          : "QR Ph merchant payment",
      ),
    ).toBeVisible();
    await expect(submit).toBeDisabled();
    await page.getByLabel("Decline").check();
    await expect(submit).toBeEnabled();
  }
  const cod = page.getByRole("radio", { name: "Cash on delivery" });
  await cod.check();
  await expect(page.getByLabel("Decline")).toHaveCount(0);
  await expect(page.getByLabel("Recipient")).toHaveValue(address.recipient);
  await captureLayouts(page, "Cash due on delivery");
  const attempts: { body: string | null; key: string }[] = [];
  await page.route("**/api/v1/checkout", async (route) => {
    const req = route.request();
    attempts.push({
      body: req.postData(),
      key: req.headers()["idempotency-key"],
    });
    expect(req.postDataJSON()).toMatchObject({
      method: "COD",
      simulation: "APPROVE",
    });
    if (attempts.length === 1) {
      expect((await route.fetch()).status()).toBe(201);
      await route.abort("failed");
    } else if (attempts.length === 2) {
      await route.fulfill({ status: 429, headers: { "Retry-After": "1" } });
    } else await route.continue();
  });
  await submit.click();
  const retry = page.getByRole("button", { name: "Retry same order" });
  await expect(retry).toBeEnabled();
  await expect(cod).toBeDisabled();
  await retry.click();
  await expect(page.locator("form").getByRole("alert")).toContainText(
    "1 second",
  );
  await expect(retry).toBeEnabled();
  expect(attempts).toHaveLength(2);
  await retry.click();
  await expect(page.getByText("Unpaid", { exact: true })).toBeVisible();
  expect(attempts).toEqual([attempts[0], attempts[0], attempts[0]]);
  expect(external).toEqual([]);
  await admin.goto(page.url().replace("/account/", "/admin/"));
  await admin.getByRole("button", { name: "Start processing" }).click();
  await admin.getByLabel("Tracking reference").fill("HN-4321");
  await admin.getByRole("button", { name: "Mark shipped" }).click();
  await admin.getByRole("button", { name: "Record failed delivery" }).click();
  await admin.getByLabel("Failure reason").fill("Refused parcel");
  await admin.getByRole("button", { name: "Confirm failed delivery" }).click();
  await expect(admin.getByText("Voided", { exact: true })).toBeVisible();
  await admin.getByLabel(/Resellable bottles/).fill("1");
  await admin.getByLabel("Inspection notes").fill("One damaged bottle");
  await captureLayouts(admin, "Failed delivery inspection");
  await admin
    .getByRole("button", { name: "Confirm warehouse receipt" })
    .click();
  await expect(admin.getByRole("heading", { name: "Returned" })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Voided", { exact: true })).toBeVisible();
  await expect(page.getByText("Tracking · HN-4321")).toBeVisible();
  const [stock] = await db
    .select()
    .from(t.inventory)
    .where(eq(t.inventory.variantId, variantId));
  expect(stock.onHand).toBe(3);
});

test("guest to customer, declined and approved receipts, admin refund and stock history", async ({
  page,
  shop,
  baseURL,
}) => {
  test.setTimeout(120000);
  const {
    admin,
    operator,
    fragranceId,
    variantId,
    secondVariantId: soldOutId,
    code,
  } = shop;
  const email = shop.email();
  const password = crypto.randomUUID();
  await page.bringToFront();
  await shop.catalog(operator, { price: 290000 });
  await page.setViewportSize({ width: 375, height: 820 });
  const browserErrors: string[] = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  await test.step("Shelf shows both prices and respects the matching sizes", async () => {
    const path = "/fragrances/" + fragranceId + "?sku=";
    const link = page.getByRole("link", { name: /Pearl Evening/ });
    const loadCart = page.waitForResponse("**/api/v1/cart", {
      timeout: 7000,
    });
    await page.goto("/fragrances?q=Pearl");
    expect(await (await loadCart).json()).toEqual({
      data: { lines: [], subtotal: 0 },
    });
    await expect(link).toContainText("From ₱1,900.00 · Sold out");
    await expect(link).toContainText("In stock · 50 ml · ₱2,900.00");
    await captureLayouts(page, "Catalog prices");
    await expect(link).toHaveAttribute("href", path + variantId.toUpperCase());
    const listing = await page.request.get("/api/v1/fragrances?q=Pearl");
    expect(listing.status()).toBe(200);
    const card = (await listing.json()).data[0];
    expect(card).toMatchObject({ fromPrice: 190000, available: true });
    expect(card).not.toHaveProperty("variant");
    await page.goto("/fragrances?q=Pearl&sizeMl=30");
    await expect(link).toHaveAttribute("href", path + soldOutId.toUpperCase());
    await expect(link).not.toContainText("₱2,900.00");
    await link.click();
    await expect(page.getByRole("button", { name: "Sold out" })).toBeDisabled();
  });
  await page.goto("/finder");
  await test.step("Find a qualifying size and open the exact SKU", async () => {
    const next = page.getByRole("button", { name: "Next", exact: true });
    await next.click();
    await next.click();
    await page.getByRole("radio", { name: /Floral/ }).check();
    await next.click();
    await page.getByRole("radio", { name: /Light and/ }).check();
    await next.click();
    const budget = page.getByLabel(/Maximum price/);
    const find = page.getByRole("button", { name: "Find my fragrances" });
    await budget.fill("0.001");
    await find.click();
    await expect(budget).toHaveAccessibleDescription(/two decimal places/);
    await budget.fill("0");
    await find.click();
    await expect(
      page.getByRole("heading", { name: /No bottles/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Edit answers" }).click();
    await budget.fill("2900");
    const response = page.waitForResponse("**/api/v1/finder");
    await find.click();
    expect((await response).request().postDataJSON()).toEqual({
      maxPrice: 290000,
      family: "FLORAL",
      intensity: "LIGHT",
    });
    await page.getByRole("link", { name: /Pearl Evening/ }).click();
    await expect(page).toHaveURL(
      baseURL +
        "/fragrances/" +
        fragranceId +
        "?sku=" +
        variantId.toUpperCase(),
    );
  });
  const headers = { Origin: baseURL ?? "", "X-HN-Request": "1" };
  expect((await page.request.get("/api/v1/admin/coupons")).status()).toBe(401);
  expect((await page.request.get("/api/v1/orders")).status()).toBe(401);
  expect(
    (
      await page.request.delete("/api/v1/cart", {
        headers,
        data: { force: true },
      })
    ).status(),
  ).toBe(400);
  const add = page.getByRole("button", { name: "Add to cart" });
  await page.getByRole("link", { name: /30 ml.*Sold out/ }).press("Enter");
  await expect(page.getByRole("button", { name: "Sold out" })).toBeDisabled();
  await expect(page.locator(".selection")).toContainText(
    soldOutId.toUpperCase(),
  );
  await expect(page.locator(".selection")).toContainText("₱1,900.00");
  await page.getByRole("link", { name: /50 ml/ }).press("Enter");
  await expect(add).toBeEnabled();
  await add.click();
  await expect(page.getByRole("link", { name: "View cart" })).toBeVisible();
  await page.getByRole("link", { name: "Cart (1)" }).click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(page.getByText("Pearl Evening")).toBeVisible();
  const quantity = page.getByRole("combobox", { name: /Quantity/ });
  await quantity.selectOption("2");
  await expect(page.getByRole("heading", { name: "₱5,800.00" })).toBeVisible();
  await quantity.selectOption("1");
  await expect(page.getByRole("heading", { name: "₱2,900.00" })).toBeVisible();
  await page.getByRole("link", { name: "Sign in to checkout" }).click();
  await page.getByRole("link", { name: "Create an account" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Customer");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  expect((await page.request.get("/api/v1/admin/orders")).status()).toBe(403);
  expect(
    (
      await page.request.post("/api/v1/checkout/quote", {
        headers,
        data: { discount: 100 },
      })
    ).status(),
  ).toBe(422);
  await page.goto("/fragrances/" + fragranceId);
  await page.getByRole("button", { name: "Save to wishlist" }).click();
  await expect(
    page.getByRole("button", { name: "Remove from wishlist" }),
  ).toBeVisible();
  const otherTab = await page.context().newPage();
  await otherTab.goto("/checkout");
  await otherTab.getByLabel("Recipient").fill("Demo");
  await otherTab.getByLabel("Cash on delivery").check();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  await expect(otherTab).toHaveURL(/\/sign-in$/);
  await otherTab.close();
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).press("Enter");
  await expect(page).toHaveURL(/\/account$/);
  await page
    .getByRole("banner")
    .getByRole("link", { name: "Wishlist", exact: true })
    .click();
  await expect(page.getByText("Pearl Evening")).toBeVisible();
  const portrait = page.locator(".saved-item img");
  await expect(portrait).toBeInViewport();
  await expect
    .poll(() =>
      portrait.evaluate(
        (img) => img instanceof HTMLImageElement && img.naturalWidth,
      ),
    )
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "Remove from wishlist" }).click();
  await expect(page.getByText(/No saved fragrances/)).toBeVisible();
  await test.step(
    "Only an operator can schedule a discount in Manila time",
    async () => {
      expect((await page.request.get("/api/v1/admin/coupons")).status()).toBe(
        403,
      );
      await admin.goto("/admin/coupons");
      await admin.getByRole("button", { name: "New coupon" }).click();
      await admin.getByLabel("Coupon code").fill(code.toLowerCase());
      await admin.getByLabel("Percent off").fill("10");
      await admin.getByLabel("Starts (Manila)").fill("2025-01-01T08:00");
      await admin.getByLabel("Ends (Manila)").fill("2024-01-01T08:00");
      const create = admin.getByRole("button", { name: "Create coupon" });
      await create.click();
      await expect(admin.locator("form").getByRole("alert")).toContainText(
        "after the start",
      );
      await admin.getByLabel("Ends (Manila)").fill("2099-01-01T08:00");
      await captureLayouts(admin, "New coupon");
      const save = admin.waitForResponse("**/api/v1/admin/coupons");
      await create.press("Enter");
      const result = await save;
      expect(result.status()).toBe(201);
      const { data } = await result.json();
      expect(data).toMatchObject({
        code,
        active: true,
        startsAt: "2025-01-01T00:00:00.000Z",
      });
      expect(
        (
          await admin.request.patch("/api/v1/admin/coupons/" + data.id, {
            headers,
            data: { code: "OTHER" },
          })
        ).status(),
      ).toBe(422);
      await expect(
        admin.getByText("Live", { exact: true }).first(),
      ).toBeVisible();
      await captureLayouts(admin, "Coupon schedule");
    },
    { timeout: 20000 },
  );
  async function checkout(
    scenario: "stale" | "decline" | "lost response" | "reload",
  ) {
    await page.goto("/checkout");
    const stale = scenario === "stale";
    await expect(
      page.getByText(stale ? "₱3,050.00" : "₱3,100.00", { exact: true }),
    ).toBeVisible();
    const fields = {
      recipient: "Demo",
      mobile: "+639000000001",
      street: "1 Example St",
      barangay: "Sample",
      city: "Manila",
      province: "Metro Manila",
      postalCode: "0123",
    };
    await page.getByLabel("Recipient").focus();
    for (const [key, value] of Object.entries(fields)) {
      await expect(page.locator("input[name=" + key + "]")).toBeFocused();
      await page.keyboard.insertText(value);
      await page.keyboard.press("Tab");
    }
    await expect(page.getByLabel("Cash on delivery")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByLabel("GCash")).toBeChecked();
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Approve")).toBeFocused();
    await page.keyboard.press(scenario === "decline" ? "ArrowRight" : "Space");
    await page.keyboard.press("Tab");
    const coupon = page.getByLabel("Coupon code");
    await expect(coupon).toBeFocused();
    if (scenario === "lost response") {
      await coupon.fill("NOT" + code);
      await coupon.press("Enter");
      await expect(page.locator("form").getByRole("alert")).toContainText(
        "unavailable",
      );
      await expect(
        page.getByRole("button", { name: "Place simulated order" }),
      ).toBeDisabled();
      await coupon.fill(code.toLowerCase());
      await coupon.press("Enter");
      await expect(page.getByText("₱2,805.00", { exact: true })).toBeVisible();
      await expect(page.getByLabel("Approve")).not.toBeChecked();
      await expect(page.getByLabel("GCash")).toBeChecked();
      const remove = page.getByRole("button", { name: "Remove coupon" });
      await expect(remove).toBeFocused();
      await remove.press("Enter");
      await expect(page.getByText("₱3,100.00", { exact: true })).toBeVisible();
      await expect(coupon).toBeFocused();
      await coupon.fill(code);
      await page.getByRole("button", { name: "Apply", exact: true }).click();
      await expect(page.getByText("−₱295.00", { exact: true })).toBeVisible();
      await expect(remove).toBeFocused();
      await page.getByLabel("Maya (formerly PayMaya)").check();
      await page.getByLabel("Approve").check();
      await expect(page.locator(".totals")).toContainText(code);
      await remove.focus();
      await captureLayouts(page, "Discounted checkout");
      await expect(page.getByLabel("Recipient")).toHaveValue("Demo");
    }
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("button", { name: "Place simulated order" }),
    ).toBeFocused();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    if (stale)
      await db
        .update(t.variants)
        .set({ unitPrice: 295000 })
        .where(eq(t.variants.id, variantId));
    let location = "";
    const attempts: { key: string | undefined; body: string | null }[] = [];
    if (!stale) {
      await page.route(
        "**/api/v1/checkout",
        async (route) => {
          const req = route.request();
          attempts.push({
            key: req.headers()["idempotency-key"],
            body: req.postData(),
          });
          if (attempts.length > 1) {
            await route.fulfill({
              status: 429,
              headers: { "Retry-After": "1" },
              json: {
                error: {
                  code: "RATE_LIMITED",
                  message: "Wait before retrying checkout.",
                  requestId: crypto.randomUUID(),
                },
              },
            });
            return;
          }
          const committed = await route.fetch();
          expect(committed.status()).toBe(201);
          location = committed.headers().location;
          expect(location).toBe(
            "/api/v1/orders/" + (await committed.json()).data.id,
          );
          await route.abort("failed");
        },
        { times: scenario === "lost response" ? 3 : 1 },
      );
    }
    await page.keyboard.press("Enter");
    if (stale) {
      await expect(page.locator("form").getByRole("alert")).toContainText(
        "Prices or quantities changed",
      );
      await page
        .getByRole("link", { name: "Review a fresh quote" })
        .press("Enter");
      await expect(page.getByText("₱3,100.00", { exact: true })).toBeVisible();
      return;
    }
    if (scenario === "lost response") {
      const retry = page.getByRole("button", { name: "Retry same order" });
      await expect(retry).toBeEnabled();
      await expect(
        page.getByRole("button", { name: "Remove coupon" }),
      ).toBeDisabled();
      await admin.getByRole("button", { name: "Edit " + code }).click();
      await expect(admin.getByLabel("Coupon code")).toHaveAttribute(
        "readonly",
        "",
      );
      await admin.getByLabel("Enabled", { exact: true }).uncheck();
      const changedCoupon = admin.waitForResponse("**/api/v1/admin/coupons/*");
      await admin.getByRole("button", { name: "Save changes" }).click();
      const paused = await changedCoupon;
      expect(paused.request().postDataJSON()).toEqual({ active: false });
      expect(paused.status()).toBe(200);
      await admin.getByRole("link", { name: "Paused", exact: true }).click();
      await expect(
        admin.getByRole("button", { name: "Edit " + code }),
      ).toBeVisible();
      for (const count of [2, 3]) {
        await retry.click();
        await expect(page.locator("form").getByRole("alert")).toContainText(
          /1 second/,
        );
        await expect(retry).toBeDisabled();
        await expect(page.getByLabel("Recipient")).toBeDisabled();
        await expect(retry).toBeEnabled();
        expect(attempts).toHaveLength(count);
        expect(attempts[count - 1]).toEqual(attempts[0]);
      }
      await captureLayouts(page, "Checkout retry after throttling");
      const replay = page.waitForResponse("**/api/v1/checkout");
      await retry.click();
      const response = await replay;
      expect(response.status()).toBe(200);
      expect(response.headers().location).toBeUndefined();
      expect(response.request().headers()["idempotency-key"]).toBe(
        attempts[0].key,
      );
      expect(response.request().postData()).toBe(attempts[0].body);
      await expect(page).toHaveURL(location.replace("/api/v1", "/account"));
      const data = response.request().postDataJSON();
      expect(data.expected).toMatchObject({
        couponCode: code,
        discount: 29500,
        total: 280500,
      });
      await expect(page.locator(".totals")).toContainText(code);
      await expect(page.locator(".totals")).toContainText("₱2,805.00");
      const missing = await page.request.post("/api/v1/checkout", {
        headers,
        data,
      });
      expect(missing.status()).toBe(400);
      const changed = await page.request.post("/api/v1/checkout", {
        headers: {
          ...headers,
          "Idempotency-Key": response.request().headers()["idempotency-key"],
        },
        data: { ...data, simulation: "DECLINE" },
      });
      expect(changed.status()).toBe(409);
      expect((await changed.json()).error.code).toBe("IDEMPOTENCY_CONFLICT");
    }
    if (scenario === "reload" || scenario === "decline") {
      await expect(
        page.getByRole("button", { name: "Retry same order" }),
      ).toBeVisible();
      await page.reload();
      await page
        .getByRole("link", { name: "Order history", exact: true })
        .click();
      await page
        .locator('a[href="' + location.replace("/api/v1", "/account") + '"]')
        .click();
    }
    await expect(page).toHaveURL(/account\/orders\/[0-9a-f-]+$/);
  }
  await checkout("stale");
  await checkout("decline");
  await expect(
    page.getByText("Payment failed", { exact: true }).first(),
  ).toBeVisible();
  await checkout("lost response");
  const receipt = page.url();
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
  await admin.goto(receipt.replace("/account/", "/admin/"));
  await expect(admin.locator(".totals")).toContainText(code);
  await admin.getByRole("button", { name: "Cancel and refund" }).click();
  await admin.getByLabel("Cancellation reason").fill("Customer request");
  await admin.getByRole("button", { name: "Confirm refund" }).click();
  await expect(
    admin.getByText("Cancelled", { exact: true }).first(),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Refunded", { exact: true }).first(),
  ).toBeVisible();
  await expect(page.locator(".totals")).toContainText("−₱295.00");
  await admin.goto("/admin/catalog?section=inventory&id=" + variantId);
  await expect(admin.getByText(/Order cancelled/).first()).toBeVisible();
  await expect(admin.getByText(/4 on hand/).first()).toBeVisible();
  await expect(
    admin.locator(".history li").filter({ hasText: "Simulated purchase" }),
  ).toHaveCount(1);
  await page.goto("/fragrances/" + fragranceId);
  await add.click();
  await expect(page.getByRole("link", { name: "View cart" })).toBeVisible();
  await checkout("reload");
  await admin.goto(page.url().replace("/account/", "/admin/"));
  await admin.getByRole("button", { name: "Start processing" }).click();
  await admin.getByLabel("Tracking reference").fill("HN-1234");
  await admin.getByRole("button", { name: "Mark shipped" }).click();
  await admin.getByRole("button", { name: "Mark delivered" }).click();
  await expect(admin.getByRole("heading", { name: "Delivered" })).toBeVisible();
  await page.reload();
  await expect(page.getByText(/HN-1234/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Delivered" })).toBeVisible();
  await page.getByRole("link", { name: "Orders", exact: true }).click();
  await expect(page.locator(".entry")).toHaveCount(3);
  await admin.setViewportSize({ width: 320, height: 760 });
  await admin.goto("/admin");
  const nav = admin.getByRole("navigation", { name: "Administration" });
  await expect(nav.getByRole("link", { name: "Overview" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(
    admin.getByRole("link", { name: /Recent orders/ }),
  ).toHaveAttribute("href", "/admin/orders");
  await admin.getByRole("link", { name: "Low stock" }).click();
  await expect(nav.getByRole("link", { name: "Catalog" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await admin.getByRole("link", { name: new RegExp(variantId, "i") }).click();
  await expect(admin.getByLabel("Low stock threshold")).toBeVisible();
  await expect(admin.getByText(/3 on hand/).first()).toBeVisible();
  expect(
    await admin.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await admin.setViewportSize({ width: 1280, height: 800 });
  await nav.getByRole("link", { name: "Customers" }).click();
  await admin.getByRole("searchbox").fill(email);
  await admin.getByRole("button", { name: "Search customers" }).click();
  await admin.getByText(email, { exact: true }).click();
  await admin.getByRole("link", { name: /View orders/ }).click();
  await expect(admin.locator(".entry")).toHaveCount(3);
  await admin.getByRole("link", { name: "View customer" }).click();
  admin.once("dialog", (dialog) => dialog.accept());
  await admin.getByLabel("Suspension reason").fill("Review pending");
  await admin.getByRole("button", { name: "Suspend customer" }).click();
  await expect(
    admin.getByRole("button", { name: "Reactivate customer" }),
  ).toBeVisible();
  expect((await page.request.get("/api/v1/orders")).status()).toBe(401);
  await admin.getByRole("button", { name: "Reactivate customer" }).click();
  await expect(
    admin.getByRole("button", { name: "Suspend customer" }),
  ).toBeVisible();
  expect(browserErrors).toEqual([]);
});

test("shelf zoom follows Motion independently of page transitions", async ({
  page,
  shop,
}) => {
  await shop.catalog(shop.operator);
  await page.goto("/fragrances?q=Pearl");
  const mode = page.getByRole("combobox", { name: "Motion", exact: true });
  const link = page.getByRole("link", { name: /Pearl Evening/ });
  const still = link.locator(".bottle-still");
  await expect(mode).toBeEnabled();
  await page.getByRole("switch", { name: "Page transitions" }).click();
  await link.hover();
  await expect(still).not.toHaveCSS("transform", "none");
  await mode.selectOption("reduced");
  await link.hover();
  await expect(still).toHaveCSS("transform", "none");
  await expect(still).toHaveCSS("transition-duration", "0s");
  await mode.selectOption("full");
  await page.mouse.move(0, 0);
  await page.keyboard.press("Tab");
  await link.focus();
  expect(await link.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
  await expect(still).not.toHaveCSS("transform", "none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(mode).toBeDisabled();
  await expect(link).toBeFocused();
  await expect(still).toHaveCSS("transform", "none");
});

test("a failed renderer download can retry on the next opening", async ({
  page,
  shop,
}) => {
  await shop.catalog(shop.operator);
  await page.goto("/fragrances/" + shop.fragranceId);
  const motion = page.getByRole("combobox", { name: "Motion", exact: true });
  await expect(motion).toBeEnabled();
  await motion.selectOption("reduced");
  const open = page.getByRole("button", { name: "View in 3D" });
  const dialog = page.getByRole("dialog");
  const scripts = "**/_next/static/chunks/*.js*";
  await page.route(scripts, (route) => route.abort());
  await open.click();
  await expect(dialog.getByRole("status")).toContainText("3D unavailable", {
    timeout: 10000,
  });
  await page.unroute(scripts);
  await expect(dialog.locator("canvas")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await open.click();
  await expect(dialog.locator(".render.ready canvas")).toBeVisible({
    timeout: 10000,
  });
  await expect(dialog).toHaveAttribute("data-entry", "manual");
});

test("the studio waits for both the entrance and the first frame", async ({
  page,
  shop,
}) => {
  await shop.catalog(shop.operator);
  await page.goto("/fragrances/" + shop.fragranceId);
  const open = page.getByRole("button", { name: "View in 3D" });
  const dialog = page.getByRole("dialog");
  const studio = dialog.locator(".studio");
  const still = studio.locator(":scope > :first-child");
  const close = dialog.getByRole("button", { name: "Close viewer" });
  await expect(page.locator(".experience-choice select")).toHaveValue("full");
  // Hold the dialog animation until the model has drawn.
  await page.evaluate(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const animation = animate.apply(this, args);
      if (this instanceof HTMLDialogElement) animation.pause();
      return animation;
    };
  });
  const finish = () =>
    dialog.evaluate((el) =>
      el.getAnimations().forEach((animation) => animation.finish()),
    );
  // Lose the first frame during flight, before the renderer reports it ready.
  await page.evaluate(() => {
    const gl = WebGL2RenderingContext.prototype;
    const draw = gl.drawElements;
    gl.drawElements = function (...args) {
      draw.apply(this, args);
      if (
        !(this.canvas instanceof HTMLCanvasElement) ||
        !this.canvas.closest(".studio")
      )
        return;
      gl.drawElements = draw;
      this.canvas.dispatchEvent(
        new Event("webglcontextlost", { cancelable: true }),
      );
    };
  });
  await open.click();
  await expect(studio).toHaveAttribute("data-view", "lost", { timeout: 15000 });
  await finish();
  await expect(dialog.getByRole("status")).toContainText("3D unavailable");
  await expect(still).toHaveCSS("opacity", "1");
  await expect(studio.locator("canvas")).toHaveCount(0);
  await close.click();
  await finish();
  await expect(open).toBeFocused();

  await open.click();
  await expect(studio).toHaveAttribute("data-view", "ready", {
    timeout: 15000,
  });
  await expect(studio).toHaveAttribute("data-live", "no");
  await expect(still).toHaveCSS("opacity", "1");
  await finish();
  await expect(studio).toHaveAttribute("data-live", "yes");
  await expect(still).toHaveCSS("opacity", "0");
  await expect(close).toBeFocused();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(dialog).toHaveAttribute("data-entry", "manual");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.locator(".experience-choice select")).toHaveValue("full");
  await expect(close).toBeFocused();
  await expect(dialog).toHaveAttribute("data-entry", "manual");
  const canvas = studio.locator("canvas");
  const frozen = await canvas.screenshot();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("slider")).toBeFocused();
  expect((await canvas.screenshot()).equals(frozen)).toBe(true);
  await close.click();
  await expect(open).toBeFocused();

  // This time hold the label fonts until the flight has finished.
  await page.evaluate(() => {
    Object.defineProperty(document.fonts, "ready", {
      value: new Promise<void>((resolve) => {
        window.addEventListener("release-fonts", () => resolve(), {
          once: true,
        });
      }),
    });
  });
  await open.click();
  await finish();
  await expect(studio).toHaveAttribute("data-view", "loading");
  await expect(still).toHaveCSS("opacity", "1");
  await page.evaluate(() => dispatchEvent(new Event("release-fonts")));
  await expect(studio).toHaveAttribute("data-live", "yes", { timeout: 15000 });
  await close.click();
  await expect(dialog).toHaveAttribute("data-returning", "");
  await dialog
    .locator("canvas")
    .evaluate((el) =>
      el.dispatchEvent(new Event("webglcontextlost", { cancelable: true })),
    );
  await expect(studio).toHaveAttribute("data-view", "lost");
  await expect(still).toHaveCSS("opacity", "1");
  await finish();
  await expect(open).toBeFocused();
});

test("twelve distinct portraits follow their bottles from discovery through inspection", async ({
  page,
  shop,
  baseURL,
}) => {
  test.setTimeout(90000);
  await register(page, baseURL, shop.email(), "CUSTOMER");
  const fixtures = new Map<string, Awaited<ReturnType<typeof shop.catalog>>>();
  for (const imageKey of images) {
    fixtures.set(
      imageKey,
      await shop.catalog(shop.operator, {
        imageKey,
        name: designs[imageKey].name,
        secondStock: 2,
        price: imageKey === "solar" ? 10000 : 300000,
      }),
    );
  }
  const solar = fixtures.get("solar"),
    iris = fixtures.get("iris");
  if (!solar || !iris) throw new Error("Missing design fixtures");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/fragrances?q=Moon");
  for (const key of images) {
    const still = page.locator(".shelf .portrait." + key);
    await expect(still.locator("img")).toHaveAttribute(
      "src",
      "/art/" + key + ".webp",
    );
    await expect(still.locator(".bottle-label")).toHaveAttribute(
      "data-name",
      designs[key].name,
    );
    await expect(still.locator("img")).toHaveJSProperty("naturalWidth", 900);
  }
  await captureLayouts(page, "Twelve bottle portraits");
  await page.goto("/finder");
  for (let step = 0; step < 4; step++)
    await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Find my fragrances" }).click();
  await expect(page.locator(".matches .portrait.solar img")).toBeVisible();
  await page.getByRole("button", { name: "Compare Solar Veil" }).click();
  await page.getByRole("link", { name: "Compare (1)" }).click();
  await expect(page.locator(".compare-column.solar img")).toHaveAttribute(
    "src",
    "/art/solar.webp",
  );
  await page.goto("/fragrances/" + iris.fragranceId);
  await expect(
    page
      .getByRole("region", { name: "You may also like" })
      .locator(".solar img"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save to wishlist" }).click();
  await expect(
    page.getByRole("button", { name: "Remove from wishlist" }),
  ).toBeVisible();
  await page.goto("/wishlist");
  await expect(page.locator(".saved-item .portrait.iris img")).toBeVisible();
  await page.goto("/fragrances/" + solar.fragranceId);
  const view = page.getByRole("button", { name: "View in 3D" });
  const dialog = page.getByRole("dialog");
  const canvas = dialog.locator(".render.ready canvas");
  for (const [size, id] of [
    [50, solar.variantId],
    [30, solar.secondVariantId],
  ] as const) {
    await page
      .locator(".sizes")
      .getByRole("link", { name: new RegExp(size + " ml") })
      .click();
    await expect(page.locator(".selection")).toContainText(id.toUpperCase());
    await view.click();
    await expect(dialog).toHaveAttribute("data-entry", "manual");
    await expect(canvas).toBeVisible({ timeout: 15000 });
    await dialog
      .getByRole("slider", { name: "Rotate bottle" })
      .press("ArrowRight");
    await captureLayouts(page, "Solar Veil " + size + " ml", false);
    if (size === 30) {
      await canvas.evaluate((el) =>
        el.dispatchEvent(new Event("webglcontextlost", { cancelable: true })),
      );
      await expect(dialog.getByRole("status")).toContainText("3D unavailable");
      await expect(dialog.locator(".bottle-still.solar img")).toBeVisible();
    }
    await page.keyboard.press("Escape");
    await expect(view).toBeFocused();
    await expect(page.locator(".selection")).toContainText(id.toUpperCase());
    await expect(
      page.getByRole("button", { name: "Add to cart" }),
    ).toBeEnabled();
  }
});

test("3D product view follows size and keeps the still on graphics loss", async ({
  page,
  shop,
}) => {
  await shop.catalog(shop.operator);
  await page.goto("/fragrances/" + shop.fragranceId);
  await expect(page.locator(".product canvas")).toHaveCount(0);
  const open = page.getByRole("button", { name: "View in 3D" });
  await open.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("50 ml");
  await expect(dialog).toHaveAttribute("data-entry", "cinematic");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(dialog).toHaveAttribute("data-entry", "manual");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.locator(".experience-choice select")).toHaveValue("full");
  const canvas = dialog.locator(".render.ready canvas");
  await expect(canvas).toHaveCount(1, { timeout: 15000 });
  await expect(dialog).toHaveAttribute("data-entry", "manual");
  await page.evaluate(() => {
    document.documentElement.style.zoom = "2";
  });
  await expect(
    dialog.getByRole("button", { name: "Reset view" }),
  ).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() => dialog.evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBeLessThanOrEqual(1);
  await page.evaluate(() => {
    document.documentElement.style.zoom = "";
  });
  const turn = dialog.getByRole("slider", { name: "Rotate bottle" });
  await turn.press("ArrowRight");
  await expect(dialog).toHaveAttribute("data-entry", "manual");
  await expect(turn).not.toHaveValue("0");
  const angle = await turn.inputValue();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".experience-choice select")).toBeDisabled();
  await expect(turn).toHaveValue(angle);
  await expect(turn).toBeFocused();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await dialog.getByRole("button", { name: "Zoom in" }).click();
  await dialog.getByRole("button", { name: "Cap view" }).click();
  await expect(
    dialog.getByRole("button", { name: "Cap view" }),
  ).toHaveAttribute("aria-pressed", "true");
  await captureLayouts(page, "Cap view", false);
  await dialog.getByRole("button", { name: "Reset view" }).click();
  await expect(turn).toHaveValue("0");
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error("No viewer");
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width * 0.75,
    bounds.y + bounds.height / 2,
  );
  await page.mouse.up();
  await expect(turn).not.toHaveValue("0");
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await open.click();
  await expect(dialog).toHaveAttribute("data-entry", "cinematic");
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => {
    document.addEventListener("animationstart", (e) => {
      if (e.animationName === "eclipse-reveal")
        document.body.dataset.transition = "yes";
    });
  });
  await page.getByRole("link", { name: /30 ml/ }).first().click();
  await expect(page.locator(".selection")).toContainText(
    shop.secondVariantId.toUpperCase(),
  );
  await open.click();
  await expect(dialog).toContainText("30 ml");
  await expect(dialog).toHaveAttribute("data-entry", "manual");
  await expect(page.locator("body")).not.toHaveAttribute(
    "data-transition",
    "yes",
  );
  await canvas.evaluate((el) =>
    el.dispatchEvent(new Event("webglcontextlost", { cancelable: true })),
  );
  await expect(dialog.getByRole("status")).toContainText("3D unavailable");
  await expect(dialog.locator(".bottle-still")).toBeVisible();
  await expect(turn).toBeHidden();
  await captureLayouts(page, "30 ml studio fallback", false);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.locator(".experience-choice select")).toHaveValue("full");
  await expect(dialog.locator("canvas")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await open.click();
  await expect(dialog).toContainText("30 ml");
  await expect(canvas).toHaveCount(1, { timeout: 15000 });
  await dialog.getByRole("button", { name: "Close viewer" }).click();
  await expect(open).toBeFocused();
  await expect(page.getByRole("button", { name: "Sold out" })).toBeDisabled();
});

test("archived bottle links require a new choice, including after review paging", async ({
  page,
  shop,
}) => {
  await shop.catalog(shop.operator, { price: 290000 });
  await writeCatalog(
    shop.operator,
    "PATCH",
    "variants",
    shop.secondVariantId,
    undefined,
    { archived: true },
  );
  const stale = shop.secondVariantId.toUpperCase();
  await page.goto(
    "/fragrances/" + shop.fragranceId + "?sku=" + stale + "&page=2",
  );
  const selection = page.locator(".selection");
  const add = page.getByRole("button", { name: "Add to cart" });
  const inspect = page.getByRole("button", { name: "View in 3D" });
  await expect(selection).toContainText("linked bottle is unavailable");
  await expect(selection).not.toContainText("₱");
  await expect(page.locator(".product")).not.toContainText(stale);
  await expect(page.locator(".sizes [aria-current]")).toHaveCount(0);
  await expect(add).toHaveCount(0);
  await expect(inspect).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Sign in to save" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Previous" }).click();
  await expect(page).toHaveURL(/page=1/);
  await expect(selection).toContainText("Choose a size");
  await expect(add).toHaveCount(0);
  await captureLayouts(page, "Choose a new bottle");
  const save = page.getByRole("link", { name: "Sign in to save" });
  const review = page
    .locator("#reviews")
    .getByRole("link", { name: "Sign in", exact: true });
  for (const link of [save, review]) {
    const target = await link.evaluate((el) =>
      el instanceof HTMLAnchorElement
        ? new URL(el.href).searchParams.get("next")
        : null,
    );
    expect(target).toBe("/fragrances/" + shop.fragranceId + "?sku=");
  }
  await save.click();
  await page.getByRole("link", { name: "Create an account" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Customer");
  await page.getByLabel("Email address").fill(shop.email());
  await page.getByLabel("Password", { exact: true }).fill(crypto.randomUUID());
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/fragrances\/[^?]+\?sku=$/);
  await expect(selection).toContainText("Choose a size");
  await expect(add).toHaveCount(0);
  await page.getByRole("link", { name: /50 ml/ }).first().click();
  await expect(page).toHaveURL(
    new RegExp("sku=" + shop.variantId.toUpperCase()),
  );
  await expect(selection).toContainText("₱2,900.00");
  await expect(inspect).toBeVisible();
  await expect(add).toBeEnabled();
  await add.click();
  await expect(page.locator(".purchase")).toContainText("1 in your cart");
});

test("fragrance recommendations open a stocked bottle and follow stock changes", async ({
  page,
  shop,
}) => {
  const { operator, fragranceId } = shop;
  await shop.catalog(operator, { stock: 0, collectionSlug: "hemera" });
  const similar = await shop.catalog(operator, { stock: 1, price: 275000 });
  const evening = await shop.catalog(operator, {
    collectionSlug: "nox",
    price: 250000,
  });
  await writeCatalog(
    operator,
    "PATCH",
    "fragrances",
    similar.fragranceId,
    undefined,
    {
      name: "Iris Mist",
      imageKey: "violet",
    },
  );
  await writeCatalog(
    operator,
    "PATCH",
    "fragrances",
    evening.fragranceId,
    undefined,
    {
      name: "Golden Dusk",
      family: "AMBER",
      intensity: "BOLD",
      imageKey: "amber",
    },
  );
  const path = "/fragrances/" + fragranceId;
  const response = await page.request.get("/api/v1" + path);
  expect(response.status()).toBe(200);
  expect((await response.json()).data).not.toHaveProperty("recommendations");
  await page.goto(path);
  await expect(page.getByRole("button", { name: "Sold out" })).toBeDisabled();
  const suggestions = page.getByRole("region", { name: "You may also like" });
  const iris = suggestions.getByRole("link", { name: /Iris Mist/ });
  await expect(iris).toContainText(/floral family/i);
  await expect(iris).toContainText("50 ml · EDP · ₱2,750.00");
  const dusk = suggestions.getByRole("link", { name: /Golden Dusk/ });
  await expect(dusk).toContainText("For evening");
  await expect(dusk).toHaveAttribute(
    "href",
    "/fragrances/" +
      evening.fragranceId +
      "?sku=" +
      evening.variantId.toUpperCase(),
  );
  await captureLayouts(page, "Fragrance recommendations");
  await iris.press("Enter");
  await expect(page.locator(".selection")).toContainText(
    similar.variantId.toUpperCase(),
  );
  await expect(page.getByRole("button", { name: "Add to cart" })).toBeEnabled();
  await shop.purchase(await shop.user(), { id: similar.variantId });
  await page.goto(path);
  await expect(dusk).toBeVisible();
  await expect(iris).toHaveCount(0);
  await writeCatalog(
    operator,
    "PATCH",
    "fragrances",
    evening.fragranceId,
    undefined,
    { status: "ARCHIVED" },
  );
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Pearl Evening" }),
  ).toBeVisible();
  await expect(dusk).toHaveCount(0);
});

test("review moderation keeps a delivered buyer's review private until approval", async ({
  page,
  shop,
  baseURL,
}) => {
  const { admin, operator, fragranceId, variantId } = shop;
  const buyer = await register(page, baseURL, shop.email(), "CUSTOMER");
  await shop.catalog(operator, { price: 290000 });
  const receipt = await deliver(operator, await shop.purchase(buyer));
  await page.setViewportSize({ width: 375, height: 820 });
  await page.goto("/account/orders/" + receipt.id);
  await admin.goto("/admin");
  const order = page.url();
  const path = "/fragrances/" + fragranceId;
  const note = "Pear and jasmine <b>after dusk</b>. " + fragranceId.slice(0, 8);
  const invitation = page.getByRole("link", { name: "Review fragrance" });
  await expect(invitation).toBeVisible();
  await invitation.click();
  await expect(page.getByText("No reviews yet.")).toBeVisible();
  await page.getByRole("button", { name: "Submit review" }).click();
  await expect(page.getByText("Choose a star rating.")).toBeVisible();
  await page.getByRole("radio", { name: "4 stars" }).press("Space");
  await page.getByLabel("Your review").fill(note);
  await captureLayouts(page, "Write a review");
  await page.getByRole("button", { name: "Submit review" }).press("Enter");
  await expect(
    page.getByText("Your review is pending approval."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit review" })).toHaveCount(
    0,
  );
  const pending = await page.request.get("/api/v1" + path + "/reviews");
  expect((await pending.json()).data).toEqual([]);
  expect((await page.request.get("/api/v1/admin/reviews")).status()).toBe(403);
  expect((await admin.request.get("/api/v1/me/reviews")).status()).toBe(403);
  await page.getByRole("link", { name: "My reviews" }).click();
  await expect(page.getByText(note)).toBeVisible();
  await expect(page.getByText("Pending", { exact: true })).toBeVisible();
  await captureLayouts(page, "My reviews");
  await admin
    .getByRole("navigation", { name: "Administration" })
    .getByRole("link", { name: "Reviews" })
    .click();
  const row = admin.getByRole("article").filter({ hasText: note }).last();
  await expect(row.getByText(note)).toBeVisible();
  await captureLayouts(admin, "Review moderation");
  await row.getByRole("button", { name: "Approve" }).click();
  await expect(admin.getByText(note)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Approved", { exact: true })).toBeVisible();
  await page.goto(path);
  await expect(page.getByText("4.0 · 1 review")).toBeVisible();
  await expect(page.getByText(note)).toBeVisible();
  await expect(page.locator("#reviews b")).toHaveCount(0);
  await captureLayouts(page, "Published review");
  await admin.getByRole("link", { name: "Approved", exact: true }).click();
  await row.getByLabel("Rejection reason").fill("Contains personal details");
  await row.getByRole("button", { name: "Reject" }).click();
  await expect(admin.getByText(note)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("No reviews yet.")).toBeVisible();
  await expect(page.getByText(note)).toHaveCount(0);
  // The purchase still qualifies if another size is the only one on sale.
  await writeCatalog(operator, "PATCH", "variants", variantId, undefined, {
    archived: true,
  });
  await page.goto(order);
  await expect(invitation).toBeVisible();
});

test("sales use inclusive Manila dates and current payments", async ({
  page,
  shop,
  baseURL,
}) => {
  const { admin, operator } = shop;
  const {
    previous,
    selected,
    next,
    from,
    to: midnight,
  } = await emptySalesPeriod();
  const to = new Date(midnight.getTime() + 86400000).toISOString();
  const analytics =
    "/api/v1/admin/analytics?from=" + from.toISOString() + "&to=" + to;
  expect((await page.request.get(analytics)).status()).toBe(401);
  const buyer = await register(page, baseURL, shop.email(), "CUSTOMER");
  expect((await page.request.get(analytics)).status()).toBe(403);
  await shop.catalog(operator, { price: 295000 });
  await deliver(operator, await shop.purchase(buyer, { createdAt: from }));
  await shop.purchase(buyer, { simulation: "DECLINE", createdAt: midnight });
  const refunded = await shop.purchase(buyer, { createdAt: midnight });
  await transitionOrder(operator, refunded, {
    expectedStatus: "PAID",
    status: "CANCELLED",
  });
  const first = await admin.request.get(
    "/api/v1/admin/analytics?from=" +
      from.toISOString() +
      "&to=" +
      midnight.toISOString(),
  );
  expect(await first.json()).toMatchObject({
    data: { orderCount: 1, paidCount: 1, paidRevenue: 310000 },
  });
  const response = await admin.request.get(analytics);
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(await response.json()).toEqual({
    data: {
      currency: "PHP",
      paidRevenue: 310000,
      orderCount: 3,
      paidCount: 1,
    },
  });
  expect((await admin.request.get(analytics + "&to=" + to)).status()).toBe(422);
  await admin.goto("/admin");
  const sales = admin.getByRole("region", { name: "Sales report" });
  await expect(sales).toBeVisible();
  await sales.getByRole("link", { name: "7 days" }).click();
  await expect(sales.getByRole("link", { name: "7 days" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await sales.locator("summary").press("Enter");
  const start = sales.getByLabel("From", { exact: true });
  const end = sales.getByLabel("Through", { exact: true });
  const submit = sales.getByRole("button", { name: "Apply dates" });
  await start.fill(selected);
  await end.fill(previous);
  await submit.press("Enter");
  await expect(sales.getByRole("alert")).toContainText("366 days");
  await expect(sales.locator("dd")).toHaveCount(0);
  await end.fill(next);
  await submit.click();
  await expect(admin).toHaveURL(
    baseURL + "/admin?from=" + selected + "&to=" + next,
  );
  await admin.reload();
  await expect(sales.locator("dd")).toHaveText([
    "₱3,100.00",
    "3",
    "1",
    "33.3%",
  ]);
  await captureLayouts(admin, "Sales by order date");
  await sales.locator("summary").click();
  await start.fill(previous);
  await end.fill(previous);
  await captureLayouts(admin, "Custom date controls");
  await submit.click();
  await expect(sales.getByText("No orders in this period.")).toBeVisible();
  await expect(sales.locator("dd")).toHaveText(["₱0.00", "0", "0", "—"]);
  await sales.getByRole("link", { name: "All time" }).click();
  await expect(admin).toHaveURL(baseURL + "/admin");
});

test("Manila leap day is a single calendar day", async ({ shop }) => {
  await shop.admin.goto("/admin?from=2024-02-29&to=2024-02-29");
  const report = shop.admin.getByRole("region", { name: "Sales report" });
  await expect(report.locator("summary")).toHaveText(/Feb 29, 2024\s*· Manila/);
});

test("draft creation and recovery from an unconfirmed adjustment", async ({
  page: admin,
  baseURL,
}) => {
  await verifyCommerceDatabase();
  const brandId = crypto.randomUUID();
  const adminEmail = brandId + "@example.test";
  const headers = { Origin: baseURL ?? "", "X-HN-Request": "1" };
  try {
    await register(admin, baseURL, adminEmail, "ADMIN");
    await db
      .insert(t.brands)
      .values({ id: brandId, slug: brandId, name: "Moon", story: "Fixture" });
    const draft = await admin.request.post("/api/v1/admin/fragrances", {
      headers,
      data: {
        ...product.parse(requests["POST /admin/fragrances"]),
        slug: brandId,
        brandId,
      },
    });
    expect(draft.status()).toBe(201);
    const fragranceId = id.parse((await draft.json()).data.id);
    expect(draft.headers().location).toBe(
      "/api/v1/admin/fragrances/" + fragranceId,
    );
    const bottle = await admin.request.post(
      draft.headers().location + "/variants",
      {
        headers,
        data: {
          sku: brandId.toUpperCase(),
          sizeMl: 50,
          unitPrice: 290000,
          concentration: "EDP",
        },
      },
    );
    expect(bottle.status()).toBe(201);
    const variantId = id.parse((await bottle.json()).data.id);
    await test.step("An unconfirmed adjustment requires a refresh", async () => {
      await admin.goto(
        "/admin/catalog?section=inventory&id=" + variantId + "&page=2",
      );
      await admin.getByLabel("Units to add or subtract").fill("1");
      await admin.getByLabel("Reason").fill("Demo receipt");
      const submit = admin.getByRole("button", { name: "Record adjustment" });
      await admin.route(
        "**/inventory/*/adjustments",
        (route) =>
          route.fulfill({
            status: 422,
            json: {
              error: {
                code: "VALIDATION_ERROR",
                requestId: crypto.randomUUID(),
                message: "Check the submitted fields.",
                fields: { delta: ["Check the value and allowed range."] },
              },
            },
          }),
        { times: 1 },
      );
      await submit.click();
      await expect(admin.getByText(/delta.*Check the value/)).toBeVisible();
      await admin.route(
        "**/inventory/*/adjustments",
        async (route) => {
          const saved = await route.fetch();
          expect(saved.status()).toBe(201);
          await route.fulfill({
            status: 201,
            json: { data: { id: crypto.randomUUID() } },
          });
        },
        { times: 1 },
      );
      await submit.click();
      await expect(admin.getByText(/Save unconfirmed/)).toBeVisible();
      await expect(submit).toBeDisabled();
      await captureLayouts(admin, "Unconfirmed inventory adjustment");
      await admin.getByRole("button", { name: "Refresh inventory" }).click();
      await expect(submit).toBeEnabled();
      await expect(admin.locator(".history li")).toHaveText([
        /1 on hand.*Demo receipt/,
      ]);
    });
  } finally {
    await db.transaction(async (tx) => {
      const fragrances = tx
        .select({ id: t.fragrances.id })
        .from(t.fragrances)
        .where(eq(t.fragrances.brandId, brandId));
      const variants = tx
        .select({ id: t.variants.id })
        .from(t.variants)
        .where(inArray(t.variants.fragranceId, fragrances));
      await tx
        .delete(t.movements)
        .where(inArray(t.movements.variantId, variants));
      await tx
        .delete(t.inventory)
        .where(inArray(t.inventory.variantId, variants));
      await tx
        .delete(t.variants)
        .where(inArray(t.variants.fragranceId, fragrances));
      await tx.delete(t.fragrances).where(eq(t.fragrances.brandId, brandId));
      await tx.delete(t.brands).where(eq(t.brands.id, brandId));
      const actor = tx
        .select({ id: t.user.id })
        .from(t.user)
        .where(eq(t.user.email, adminEmail));
      await tx
        .delete(t.adminActivity)
        .where(inArray(t.adminActivity.actorId, actor));
      await tx.delete(t.user).where(eq(t.user.email, adminEmail));
    });
  }
});

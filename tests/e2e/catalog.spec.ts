import { expect, test } from "@playwright/test";

test("browse, share an empty search and reset the catalog", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const header = await page.getByRole("banner").boundingBox();
  const title = await page.getByRole("heading", { level: 1 }).boundingBox();
  expect(header && title && header.y + header.height <= title.y).toBe(true);
  await page.getByRole("link", { name: "Shop", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Fragrances", exact: true }),
  ).toBeVisible();
  await page.getByRole("searchbox").fill("missing-" + crypto.randomUUID());
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/q=missing-/);
  await page.reload();
  await expect(
    page.getByText("No fragrances on this page.", { exact: false }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Reset", exact: true }).click();
  await expect(page.getByRole("searchbox")).toHaveValue("");
});

test("mobile filters are keyboard accessible and persist through sorting", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/fragrances");
  const price = page.getByLabel("Maximum ₱");
  const filters = page.locator(".browse-tools summary");
  await expect(filters).toBeVisible();
  await expect(price).toBeHidden();
  await filters.focus();
  await expect(filters).toBeFocused();
  await page.keyboard.press("Enter");
  await price.fill("2450.50");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(/maxPhp=2450.50/);
  await page.getByLabel("Sort fragrances").selectOption("price_desc");
  await expect(page).toHaveURL(/sort=price_desc/);
  await page.reload();
  await filters.click();
  await expect(price).toHaveValue("2450.5");
  await expect(page.getByLabel("Sort fragrances")).toHaveValue("price_desc");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});

test("cart icon leads to a recoverable error and an empty cart", async ({
  page,
}) => {
  await page.route("**/api/v1/cart", (route) =>
    route.fulfill({ status: 503, json: {} }),
  );
  await page.goto("/fragrances");
  await page.getByRole("link", { name: "Cart", exact: true }).click();
  const retry = page.getByRole("button", { name: /Cart unavailable/ });
  await expect(retry).toBeVisible();
  await page.unroute("**/api/v1/cart");
  await retry.click();
  await expect(page.getByText("Your cart is empty.")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Explore fragrances" }),
  ).toHaveAttribute("href", "/fragrances");
});

test("anonymous requests cannot read stock or change the catalog", async ({
  request,
}) => {
  const result = await request.get("/api/v1/admin/inventory");
  expect(result.status()).toBe(401);
  expect(result.headers()["cache-control"]).toContain("no-store");
  const denied = await request.post("/api/v1/admin/brands", {
    data: { name: "Denied" },
  });
  expect(denied.status()).toBe(403);
});

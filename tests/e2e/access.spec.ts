import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { db } from "../../src/server/db";
import { user } from "../../src/server/db/schema";
import { captureLayouts } from "./visual";
import { register, test } from "./shop";

test("restricts staff and revokes an open operator tab", async ({
  page,
  shop,
  baseURL,
}) => {
  const { admin, operator } = shop;
  await shop.catalog(operator);
  const other = await register(page, baseURL, shop.email(), "ADMIN");
  await db
    .update(user)
    .set({ adminProfile: "CATALOG" })
    .where(eq(user.id, other.id));
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "House overview" }),
  ).toBeVisible();
  await expect(page.getByText("Recent orders")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Customers" })).toHaveCount(0);
  await page.goto("/admin/customers");
  await expect(page).toHaveURL("/admin");
  for (const path of ["orders", "customers", "staff", "reviews"]) {
    expect((await page.request.get("/api/v1/admin/" + path)).status()).toBe(
      403,
    );
  }
  await page.goto("/admin/catalog");
  await expect(
    page.getByRole("heading", { name: "Catalog studio" }),
  ).toBeVisible();
  await admin.goto("/admin/staff");
  const form = admin.locator(".admin-record").filter({ hasText: other.id });
  await captureLayouts(admin, "Staff access");
  await form.getByLabel("Profile").selectOption("OPERATIONS");
  await form.getByRole("button", { name: "Save access" }).click();
  await expect(form.getByText(/Operations Admin · Active/)).toBeVisible();
  expect(
    (await page.request.get("/api/v1/admin/activity/export")).status(),
  ).toBe(401);
  expect(
    (
      await page.request.patch("/api/v1/admin/inventory/" + shop.variantId, {
        headers: { origin: baseURL ?? "", "X-HN-Request": "1" },
        data: { lowStockThreshold: 23 },
      })
    ).status(),
  ).toBe(401);
});

test("filters activity and downloads CSV after explicit logout", async ({
  page,
  shop,
  baseURL,
}) => {
  const email = shop.email(),
    password = crypto.randomUUID();
  const { admin } = shop;
  const other = await register(page, baseURL, email, "ADMIN", password);
  await db
    .update(user)
    .set({ adminProfile: "OPERATIONS" })
    .where(eq(user.id, other.id));
  const response = await page.request.post("/api/auth/sign-in/email", {
    headers: { origin: baseURL ?? "" },
    data: { email, password },
  });
  expect(response.ok()).toBe(true);
  await page.goto("/admin/catalog");
  await expect(
    page.getByRole("heading", { name: "Inventory", exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "fragrances" })).toHaveCount(0);
  await page.goto("/admin/activity");
  await expect(page.getByLabel("Administrator ID")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Login", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  await admin.goto("/admin/activity");
  await admin.getByLabel("Administrator ID").fill(other.id);
  await admin.getByLabel("Category").selectOption("AUTH");
  await admin.getByRole("button", { name: "Apply filters" }).click();
  await expect(
    admin.getByRole("heading", { name: "Logout", exact: true }),
  ).toBeVisible();
  await captureLayouts(admin, "Administrator activity");
  const download = admin.waitForEvent("download");
  await admin.getByRole("link", { name: "Download CSV" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.csv$/);
});

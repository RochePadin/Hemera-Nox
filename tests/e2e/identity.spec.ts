import { expect } from "@playwright/test";
import { register, test } from "./shop";
import { address } from "../commerce-fixture";
import { cartRequest } from "../../src/server/modules/commerce/shopping";

test("an uncertain checkout cannot follow an account switch", async ({
  page,
  shop,
  baseURL,
}) => {
  await shop.catalog(shop.operator);
  const buyer = await register(page, baseURL, shop.email(), "CUSTOMER");
  await cartRequest(buyer, undefined, "PUT", shop.variantId, 1);
  await page.goto("/checkout");
  for (const [key, value] of Object.entries(address))
    if (key !== "country")
      await page.locator('input[name="' + key + '"]').fill(value);
  await page.getByLabel("Cash on delivery").check();
  let attempts = 0;
  await page.route("**/api/v1/checkout", async (route) => {
    attempts++;
    await route.abort("failed");
  });
  await page.getByRole("button", { name: "Place simulated order" }).click();
  const retry = page.getByRole("button", { name: "Retry same order" });
  await expect(retry).toBeEnabled();
  await register(page, baseURL, shop.email(), "CUSTOMER");
  await retry.click();
  await expect(page).toHaveURL(/\/account\/orders$/);
  await expect(page.getByText("No orders to show here.")).toBeVisible();
  expect(attempts).toBe(1);
});

test("guest and customer boundaries on mobile", async ({ page, shop }) => {
  const email = shop.email();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.getByRole("link", { name: "Create an account" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Demo");
  const password = crypto.randomUUID();
  const replacement = crypto.randomUUID();
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  const signup = page.waitForResponse("**/api/auth/sign-up/email");
  await page.getByRole("button", { name: "Create account" }).click();
  expect((await signup).ok()).toBe(true);
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByText(email)).toBeVisible();
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/account$/);
  await page.getByLabel("Display name").fill("Evening");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText("Name saved.")).toBeVisible();
  await page.getByText("Change password", { exact: true }).click();
  await page.getByLabel("Current password").fill(password);
  await page.getByLabel("New password").fill(replacement);
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(
    page.getByText("Password changed.", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  await expect((await page.request.get("/api/v1/me")).status()).toBe(401);
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(replacement);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByLabel("Display name")).toHaveValue("Evening");
});

test("desktop sign-in reports field errors and restores keyboard focus", async ({
  page,
}) => {
  await page.goto("/sign-in");
  const email = page.getByLabel("Email address");
  await email.focus();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Password")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(email).toBeFocused();
  await expect(email).toHaveAccessibleDescription(
    "Enter a valid email address.",
  );
});

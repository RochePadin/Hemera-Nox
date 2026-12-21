import { expect, type Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { test, register } from "./shop";
import { address } from "../commerce-fixture";
import { captureLayouts } from "./visual";
import { cartRequest } from "../../src/server/modules/commerce/shopping";
import { saveCoupon } from "../../src/server/modules/commerce/coupons";
import { db } from "../../src/server/db";
import { user } from "../../src/server/db/schema";

async function confirm(page: Page, name: string) {
  const form = page.locator(".return-panel");
  await form.getByRole("button", { name, exact: true }).click();
  const button = form.getByRole("button", {
    name: "Confirm " + name.toLowerCase(),
    exact: true,
  });
  const saved = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      /\/returns(?:\/[^/]+\/actions)?$/.test(r.url()),
  );
  await button.click();
  expect((await saved).ok(), name).toBe(true);
  await expect(button).toHaveCount(0);
  await expect(form.getByRole("alert")).toHaveCount(0);
}

test("reconciles a new fragrance from purchase to refund and shows a partial refund", async ({
  page,
  shop,
  browser,
  baseURL,
}) => {
  test.setTimeout(120000);
  const { admin, operator, code } = shop;
  const { variantId, fragranceId } = await shop.catalog(operator, {
    name: "Solar Veil",
    imageKey: "solar",
    price: 160000,
  });
  const buyer = await register(page, baseURL, shop.email(), "CUSTOMER");
  const staff = await browser.newPage({ baseURL });
  for (const p of [page, staff, admin]) p.setDefaultTimeout(15000);
  try {
    const operations = await register(staff, baseURL, shop.email(), "ADMIN");
    await db
      .update(user)
      .set({ adminProfile: "OPERATIONS" })
      .where(eq(user.id, operations.id));
    await saveCoupon(operator, {
      code,
      percentOff: 10,
      active: true,
      startsAt: new Date(Date.now() - 60000).toISOString(),
      endsAt: new Date(Date.now() + 600000).toISOString(),
    });
    await cartRequest(buyer, undefined, "PUT", variantId, 2);
    await page.goto("/checkout");
    for (const [field, value] of Object.entries(address))
      if (field !== "country")
        await page.locator('input[name="' + field + '"]').fill(value);
    await page.getByLabel("Coupon code").fill(code);
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(page.getByText(/Coupon applied/)).toBeVisible();
    await page.getByRole("radio", { name: "Cash on delivery" }).check();
    await page.route(
      "**/api/v1/checkout",
      async (route) => {
        expect((await route.fetch()).status()).toBe(201);
        await route.abort("failed");
      },
      { times: 1 },
    );
    await page.getByRole("button", { name: "Place simulated order" }).click();
    await page.getByRole("button", { name: "Retry same order" }).click();
    await expect(page).toHaveURL(/account\/orders\/[a-f0-9-]+$/, {
      timeout: 15000,
    });
    await expect(page.getByText(/Due on delivery.*3,030/)).toBeVisible();
    const url = page.url();
    const baseline = (
      await (await admin.request.get("/api/v1/admin/dashboard")).json()
    ).data.paidRevenue;
    await staff.goto(url.replace("/account/", "/admin/"));
    await staff.getByRole("button", { name: "Start processing" }).click();
    await staff.getByLabel("Tracking reference").fill("TEST-DELIVERY");
    await staff.getByRole("button", { name: "Mark shipped" }).click();
    await staff
      .getByRole("button", { name: "Mark delivered and collect cash" })
      .click();
    await expect(staff.getByText("No returns requested.")).toBeVisible();
    await page.goto("/fragrances/" + fragranceId);
    await page
      .getByRole("radio", { name: "5 stars", exact: true })
      .press("Space");
    await page.getByRole("button", { name: "Submit review" }).click();
    await expect(
      page.getByText("Your review is pending approval."),
    ).toBeVisible();
    await admin.goto("/admin/reviews");
    const row = admin
      .locator("article.entry")
      .filter({ hasText: "Solar Veil" });
    await row.getByRole("button", { name: "Approve" }).click();
    await expect(row).toHaveCount(0);
    await page.goto(url);
    await page.getByText("Request a return", { exact: true }).click();
    await page.getByLabel(/Solar Veil.*up to/).fill("1");
    await page.getByLabel("Return reason").fill("Damaged cap");
    await page.getByLabel("What happened?").fill("Cap arrived cracked.");
    await captureLayouts(page, "Request a partial return");
    await confirm(page, "Submit request");
    await expect(page.locator(".return-panel h3")).toContainText("Submitted");
    await staff.goto("/admin/returns");
    await staff
      .getByRole("link", { name: /Return .*Order/ })
      .first()
      .click();
    await staff
      .getByLabel("Reject reason")
      .fill("Please confirm when damage occurred");
    await confirm(staff, "Reject");
    await expect(staff.locator(".return-panel h3")).toContainText("Rejected");
    await page.reload();
    await page
      .getByLabel("Appeal reason")
      .fill("The seal was still intact on arrival");
    await confirm(page, "Appeal");
    await expect(page.locator(".return-panel h3")).toContainText("Appealed");
    await admin.goto(staff.url());
    await admin.getByLabel("Overturn reason").fill("Verified delivery damage");
    await captureLayouts(admin, "Resolve appeal");
    await confirm(admin, "Overturn");
    await expect(admin.locator(".return-panel h3")).toContainText("Approved");
    await page.reload();
    await page.getByLabel("Simulated tracking reference").fill("HN-RET-12");
    await confirm(page, "Record shipment");
    await expect(page.locator(".return-panel h3")).toContainText("Shipped");
    await staff.reload();
    await confirm(staff, "Receive");
    await staff.getByLabel("Damaged", { exact: true }).fill("1");
    await captureLayouts(staff, "Return inspection");
    await confirm(staff, "Inspect");
    await staff.getByLabel("Refund reason").fill("Warehouse verified damage");
    await confirm(staff, "Refund");
    await expect(staff.getByText(/Net paid.*1,590/)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/Net paid.*1,590/)).toBeVisible();
    await expect(page.locator(".return-panel h3")).toContainText("Closed");
    await captureLayouts(page, "Refunded unit");
    await expect(page.getByText(/Refunded .*1,440/)).toBeVisible();
    const updated = (
      await (await admin.request.get("/api/v1/admin/dashboard")).json()
    ).data;
    expect(updated.paidRevenue - baseline).toBe(159000);
    const csv = await admin.request.get(
      "/api/v1/admin/activity/export?category=REFUND&actorId=" + operations.id,
    );
    expect((await csv.text()).match(/RETURN_REFUND/g)).toHaveLength(1);
  } finally {
    await staff.close();
  }
});

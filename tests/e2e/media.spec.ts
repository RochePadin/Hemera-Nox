import { expect } from "@playwright/test";
import { test, register } from "./shop";
import { deliver } from "../commerce-fixture";
import {
  moderateReview,
  reviewHistory,
} from "../../src/server/modules/commerce/reviews";
import { captureLayouts } from "./visual";

test("publishes a star-only rating once across sizes", async ({
  shop,
  page,
  baseURL,
  browser,
}) => {
  const { operator, variantId, secondVariantId, fragranceId } = shop;
  const buyer = await register(page, baseURL, shop.email(), "CUSTOMER");
  await shop.catalog(operator, { secondStock: 1 });
  for (const id of [variantId, secondVariantId])
    await deliver(operator, await shop.purchase(buyer, { id }));
  const path = "/fragrances/" + fragranceId + "?sku=" + variantId.toUpperCase();
  await page.goto(path);
  await page.getByRole("radio", { name: "5 stars" }).press("Space");
  await page.getByLabel("Purchased size").selectOption(variantId);
  await captureLayouts(page, "Star-only rating");
  await page.getByRole("button", { name: "Submit review" }).click();
  await expect(
    page.getByText("Your review is pending approval."),
  ).toBeVisible();
  const [review] = (await reviewHistory(buyer, {})).data;
  await moderateReview(operator, review.id, { status: "APPROVED" });
  const other = await browser.newPage({ baseURL });
  try {
    await register(other, baseURL, shop.email(), "CUSTOMER");
    await other.goto(path);
    await expect(other.getByText("5.0 · 1 review")).toBeVisible();
    await expect(other.getByText(/Verified purchase · 50 ml/)).toBeVisible();
    await other.getByRole("button", { name: "Helpful · 0" }).click();
    await other
      .getByRole("button", { name: "Remove helpful vote · 1" })
      .click();
    await expect(
      other.getByRole("button", { name: "Helpful · 0" }),
    ).toBeEnabled();
    await other.getByRole("link", { name: "Most helpful" }).click();
    await expect(other).toHaveURL(
      new RegExp("sku=" + variantId.toUpperCase() + "&sort=helpful#reviews"),
    );
  } finally {
    await other.close();
  }
});

test("withdraws media when approval changes", async ({
  shop,
  page,
  baseURL,
  request,
}) => {
  const { operator, fragranceId } = shop;
  const buyer = await register(page, baseURL, shop.email(), "CUSTOMER");
  await shop.catalog(operator);
  await deliver(operator, await shop.purchase(buyer));
  const path = "/fragrances/" + fragranceId;
  await page.goto(path);
  const picker = page.getByLabel("Add a photo or video");
  const submit = page.getByRole("button", { name: "Submit review" });
  await page.getByRole("radio", { name: "5 stars" }).press("Space");
  await picker.setInputFiles({
    name: "bad.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("invalid"),
  });
  await expect(
    page.getByRole("button", { name: "Retry upload" }),
  ).toBeVisible();
  await expect(submit).toBeDisabled();
  await captureLayouts(page, "Failed upload");
  await page.getByRole("button", { name: "Dismiss", exact: true }).click();
  await expect(submit).toBeEnabled();
  await picker.setInputFiles("public/art/amber.webp");
  await expect(
    page.getByRole("button", { name: "Remove photo 1" }),
  ).toBeVisible();
  await submit.click();
  await expect(
    page.getByText("Your review is pending approval."),
  ).toBeVisible();
  const [review] = (await reviewHistory(buyer, {})).data;
  const media = "/api/v1/media/" + review.media[0].id;
  expect((await request.get(media)).status()).toBe(404);
  await moderateReview(operator, review.id, { status: "APPROVED" });
  await page.reload();
  await expect(page.getByRole("img", { name: /Buyer photo 1/ })).toBeVisible();
  await captureLayouts(page, "Published photo");
  const range = () => request.get(media, { headers: { Range: "bytes=0-15" } });
  expect((await range()).status()).toBe(206);
  await moderateReview(operator, review.id, {
    status: "REJECTED",
    reason: "Contains personal details",
  });
  expect((await range()).status()).toBe(404);
  await page.reload();
  await expect(page.getByRole("img", { name: /Buyer photo 1/ })).toHaveCount(0);
  await captureLayouts(page, "Withdrawn photo");
});

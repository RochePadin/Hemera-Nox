import { expect, test } from "@playwright/test";

test("the local reference renders and sends a same-origin catalog request", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(60000);
  const external = new Set<string>();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && url.origin !== baseURL)
      external.add(url.origin);
  });
  page.on("console", (msg) => {
    if (
      msg.type() === "error" &&
      msg.text().includes("Content Security Policy")
    )
      errors.push(msg.text());
  });
  const response = await page.goto("/docs");
  expect(response?.status()).toBe(200);
  await expect(
    page.getByRole("heading", { name: "Hemera Nox", exact: true }).first(),
  ).toBeVisible({ timeout: 20000 });
  await expect(
    page.getByText("List fragrances", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("link", { name: "Better Auth", exact: true }).click();
  await expect(page.getByText("/api/auth/get-session")).toBeVisible();
  await page.locator(".reference-bar summary").click();
  await page
    .getByRole("button", { name: /test request/i })
    .first()
    .click();
  const sent = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/fragrances" &&
      r.request().method() === "GET",
  );
  await page.getByRole("button", { name: /^send/i }).first().click();
  expect((await sent).status()).toBe(200);
  expect([...external]).toEqual([]);
  expect(errors).toEqual([]);
});

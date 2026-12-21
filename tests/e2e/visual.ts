import { expect, test, type Page } from "@playwright/test";

export const widths = [360, 768, 1440];

export async function captureLayout(
  page: Page,
  state: string,
  fullPage = false,
) {
  if (process.env.HN_VISUAL !== "1") return;
  const width = page.viewportSize()?.width;
  if (!width) throw new Error("Visual checks require a viewport.");
  await page.evaluate(() => document.fonts.ready);
  const body = await page.screenshot({ fullPage, animations: "disabled" });
  await test
    .info()
    .attach(`${state} · ${width}px`, { body, contentType: "image/png" });
  const content = await page.evaluate(
    () => document.documentElement.scrollWidth,
  );
  expect
    .soft(content, `${state} overflows at ${width}px`)
    .toBeLessThanOrEqual(width);
}

export async function captureLayouts(
  page: Page,
  state: string,
  fullPage = true,
) {
  if (process.env.HN_VISUAL !== "1") return;
  const original = page.viewportSize();
  if (!original) throw new Error("Visual checks require a viewport.");
  try {
    for (const width of widths) {
      await test.step(`${state} at ${width}px`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await captureLayout(page, state, fullPage);
      });
    }
  } finally {
    await page.setViewportSize(original);
  }
}

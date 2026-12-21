import { test, expect, type Page } from "@playwright/test";
import { captureLayout, widths } from "./visual";

if (process.env.HN_VISUAL === "1") {
  test("measures cold artwork and WebGL submissions on a ten-second scroll", async ({
    page,
    browser,
  }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/");
    await expect(page.locator(".render.ready canvas")).toBeVisible({
      timeout: 15000,
    });
    const metrics = await page.evaluate(async () => {
      const canvas = document.querySelector<HTMLCanvasElement>(
        ".render.ready canvas",
      );
      const gl = canvas?.getContext("webgl2");
      const journey = document.querySelector<HTMLElement>(".journey");
      if (!gl || !journey) throw new Error("Missing panorama");
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      const renderer = String(
        gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
      );
      const distance = journey.clientHeight - innerHeight;
      let drew = false;
      for (const method of ["drawElements", "drawArrays"] as const) {
        const original = gl[method];
        Object.defineProperty(gl, method, {
          value: new Proxy(original, {
            apply(target, context, args) {
              drew = true;
              return Reflect.apply(target, context, args);
            },
          }),
        });
      }
      const frames: number[] = [];
      let draws = 0;
      const raf = () =>
        new Promise<number>((resolve) => requestAnimationFrame(resolve));
      const start = await raf();
      let last = start;
      while (last - start < 10000) {
        scrollTo({
          top: (distance * (last - start)) / 10000,
          behavior: "instant",
        });
        const now = await raf();
        frames.push(now - last);
        last = now;
        if (drew) draws++;
        drew = false;
      }
      frames.sort((a, b) => a - b);
      const art = performance
        .getEntriesByType("resource")
        .filter(
          (e): e is PerformanceResourceTiming =>
            e instanceof PerformanceResourceTiming &&
            new URL(e.name).pathname.startsWith("/art/"),
        );
      return {
        renderer,
        viewport: [innerWidth, innerHeight],
        dpr: devicePixelRatio,
        encodedBytes: art.reduce(
          (sum, resource) => sum + resource.encodedBodySize,
          0,
        ),
        images: art.map((entry) => new URL(entry.name).pathname),
        elapsedMs: last - start,
        draws,
        drawsPerSecond: (1000 * draws) / (last - start),
        medianMs: frames[Math.floor(frames.length / 2)],
        p95ms: frames[Math.floor(frames.length * 0.95)],
        maxMs: frames.at(-1),
      };
    });
    const result = JSON.stringify(
      { ...metrics, browser: browser.version() },
      null,
      2,
    );
    await test.info().attach("Cold homepage artwork and foreground timing", {
      body: result,
      contentType: "application/json",
    });
    console.log(result);
    expect(metrics.images).toEqual(
      expect.arrayContaining([
        "/art/citrus.webp",
        "/art/rose.webp",
        "/art/amber.webp",
      ]),
    );
    expect(metrics.encodedBytes).toBeGreaterThan(0);
    expect(metrics.encodedBytes).toBeLessThanOrEqual(3000000);
    expect(metrics.draws).toBeGreaterThan(0);
    if (/Iris.*Xe/i.test(metrics.renderer))
      expect(metrics.drawsPerSecond).toBeGreaterThanOrEqual(30);
  });
}

async function expectBottleAboveHeading(page: Page, chapter: string) {
  const orbit = page.locator(".orbit");
  await expect(orbit).toHaveCSS("opacity", "1");
  await expect
    .poll(async () => {
      const dial = await orbit.boundingBox();
      const title = await page.locator("#" + chapter + "-title").boundingBox();
      return !!dial && !!title && dial.y > 0 && dial.y + dial.height < title.y;
    })
    .toBe(true);
}

test("living panorama can pause, mute and simplify through both handoffs", async ({
  page,
}) => {
  await page.goto("/");
  const panel = page.locator(".panorama");
  await expect(panel).toHaveAttribute("data-mode", "full");
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" && msg.text().includes("Shader"))
      errors.push(msg.text());
  });
  await expect(panel.locator(".render.ready canvas")).toBeVisible({
    timeout: 15000,
  });
  const sound = page.getByRole("button", { name: "Ambient sound" });
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  const water = panel.locator("canvas.landscape");
  const image = () =>
    water.evaluate((node) =>
      node instanceof HTMLCanvasElement ? node.toDataURL() : "",
    );
  const first = await image();
  await expect.poll(async () => (await image()) !== first).toBe(true);
  await page.getByRole("button", { name: "Pause scenery" }).click();
  const frozen = await image();
  await page.waitForTimeout(150);
  expect((await image()) === frozen).toBe(true);
  const midpoint = () =>
    page.evaluate(() =>
      scrollTo({
        top:
          ((document.querySelector(".journey")?.clientHeight ?? 0) -
            innerHeight) *
          0.375,
        behavior: "instant",
      }),
    );
  await midpoint();
  await expect(panel).toHaveAttribute("data-morph", "");
  await expect.poll(async () => (await image()) !== frozen).toBe(true);
  await page.getByRole("button", { name: "Resume scenery" }).click();
  await page
    .locator("#nox")
    .evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
  await expect(panel).toHaveAttribute("data-bottle", "amber");
  await expect(panel).not.toHaveAttribute("data-morph", "");
  await midpoint();
  await expect(panel).toHaveAttribute("data-morph", "");
  const mode = page.getByRole("combobox", { name: "Motion", exact: true });
  await mode.selectOption("simplified");
  await midpoint();
  await expect(panel).not.toHaveAttribute("data-morph", "");
  await expect(water).toBeVisible();
  await mode.selectOption("reduced");
  await page.reload();
  await expect(mode).toHaveValue("reduced");
  await expect(panel.locator("canvas")).toHaveCount(0);
  await expect(
    page.getByRole("switch", { name: "Page transitions" }),
  ).toBeDisabled();
  expect(errors).toEqual([]);
});

test("the solid bottle breaks from the cap and returns from the base on either scroll direction", async ({
  page,
}) => {
  // Retain this test's framebuffer so we can sample the actual foreground alpha.
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(
      HTMLCanvasElement.prototype.getContext,
      {
        apply(target, canvas, args) {
          if (args[0] === "webgl2")
            args[1] = { ...args[1], preserveDrawingBuffer: true };
          return Reflect.apply(target, canvas, args);
        },
      },
    );
  });
  await page.goto("/");
  const canvas = page.locator(".render.ready canvas");
  await expect(canvas).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: "Pause scenery" }).click();
  for (const p of [
    0.35, 0.375, 0.455, 0.605, 0.625, 0.705, 0.605, 0.455, 0.35,
  ]) {
    await page.locator(".journey").evaluate(
      (el, progress) =>
        scrollTo({
          top: (el.clientHeight - innerHeight) * progress,
          behavior: "instant",
        }),
      p,
    );
    await expect
      .poll(() =>
        canvas.evaluate((node) => {
          if (!(node instanceof HTMLCanvasElement))
            throw new Error("No foreground");
          const ctx = new OffscreenCanvas(100, 100).getContext("2d");
          if (!ctx) throw new Error("No sampling context");
          ctx.drawImage(node, 0, 0, 100, 100);
          const opacityCount = (x: number, y: number, width: number) => {
            const pixels = ctx.getImageData(x, y, width, 9).data;
            let opaque = 0;
            for (let i = 3; i < pixels.length; i += 4)
              if (pixels[i] > 210) opaque++;
            return opaque;
          };
          const stream = ctx.getImageData(0, 0, 100, 100).data;
          let visible = 0;
          for (let i = 3; i < stream.length; i += 4)
            if (stream[i] > 25) visible++;
          return {
            cap: opacityCount(42, 19, 16) > 72,
            base: opacityCount(42, 72, 16) > 72,
            visible: visible > 100,
            diagonal: opacityCount(38, 55, 10) - opacityCount(52, 55, 10) > 32,
          };
        }),
      )
      .toMatchObject({
        cap: false,
        base: p !== 0.375 && p !== 0.625,
        visible: true,
        // Solar rays open evenly. The diagonal cut clears the right side first.
        ...(p === 0.35 || p === 0.605 ? { diagonal: p === 0.605 } : {}),
      });
  }
});

test("keyboard skip and a static poster with reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Beyond Time.",
  );
  await page.getByRole("link", { name: "Skip to discovery" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#discovery")).toBeInViewport();
  await expect(page.locator(".panorama[data-night]")).toBeAttached();
  await expect(page.locator(".render canvas")).toHaveCount(0);
  await expect(page.locator(".still")).toBeVisible();
  await expect(page.locator("canvas.landscape")).toHaveCount(0);
  await expect(page.locator(".panorama")).toHaveAttribute(
    "data-bottle",
    "amber",
  );
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Start the Finder" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/finder$/);
  await expect(
    page.getByRole("radio", { name: "No preference" }),
  ).toBeChecked();
});

test("direct shopping remains available without WebGL", async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = new Proxy(getContext, {
      apply(target, canvas, args) {
        return args[0] === "webgl2"
          ? null
          : Reflect.apply(target, canvas, args);
      },
    });
  });
  await page.goto("/");
  await page.getByRole("link", { name: "Scroll to explore" }).click();
  await expect(page.locator("#hemera")).toBeInViewport();
  await expect(page.locator(".render canvas")).toHaveCount(0);
  await expect(page.locator(".still")).toBeVisible();
  await expect(page.locator("canvas.landscape")).toBeVisible();
  await page.getByRole("button", { name: "Pause scenery" }).click();
  await expect(
    page.getByRole("button", { name: "Resume scenery" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Explore Hemera" }),
  ).toHaveAttribute("href", "/collections/hemera");
  await page.getByRole("link", { name: "Shop", exact: true }).click();
  await expect(page).toHaveURL(/\/fragrances$/);
});

test("one live scene follows both scroll directions and live motion changes", async ({
  page,
}) => {
  await page.goto("/");
  const webgl = await page.evaluate(
    () => !!document.createElement("canvas").getContext("webgl2"),
  );
  test.skip(!webgl, "No WebGL2 on this browser");
  const canvas = page.locator(".render.ready canvas");
  await expect(canvas).toHaveCount(1, { timeout: 15000 });
  for (const [id, key] of [
    ["hemera", "citrus"],
    ["eternal", "rose"],
    ["nox", "amber"],
    ["eternal", "rose"],
    ["hemera", "citrus"],
  ]) {
    await page.locator("#" + id).evaluate((el) => el.scrollIntoView());
    await expect(page.locator(".panorama")).toHaveAttribute("data-bottle", key);
    await expect(canvas).toHaveCount(1);
  }
  await page.locator("#nox").evaluate((el) => el.scrollIntoView());
  await expect(page.locator(".panorama[data-night]")).toBeAttached();
  await page.evaluate(() => scrollTo(0, 0));
  await expect(page.locator(".panorama[data-night]")).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(canvas).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(canvas).toHaveCount(1);
});

for (const [chapter, midpoint] of [
  ["eternal", 0.375],
  ["nox", 0.625],
] as const) {
  for (const paused of [false, true]) {
    test(
      "graphics loss during the " +
        chapter +
        " handoff with scenery " +
        (paused ? "paused" : "running"),
      async ({ page }) => {
        if (paused) await page.setViewportSize({ width: 360, height: 740 });
        await page.goto("/");
        const panel = page.locator(".panorama");
        const canvas = panel.locator(".render.ready canvas");
        await expect(canvas).toHaveCount(1, { timeout: 15000 });
        if (paused)
          await page.getByRole("button", { name: "Pause scenery" }).click();
        await page.locator(".journey").evaluate(
          (el, fraction) =>
            scrollTo({
              top: (el.clientHeight - innerHeight) * fraction,
              behavior: "instant",
            }),
          midpoint,
        );
        await expect(panel).toHaveAttribute("data-morph", "");
        const top = await page.evaluate(() => scrollY);
        await canvas.evaluate((el) => {
          el.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
          el.dispatchEvent(new Event("webglcontextrestored"));
        });
        await expect(panel.locator(".render canvas")).toHaveCount(0);
        await expect(panel).not.toHaveAttribute("data-morph", "");
        await expect(panel.locator(".still")).toBeVisible();
        if (paused) await expectBottleAboveHeading(page, chapter);
        expect(await page.evaluate(() => scrollY)).toBe(top);
        await expect(panel.locator("canvas.landscape")).toBeVisible();
        await expect(
          page.getByRole("button", {
            name: paused ? "Resume scenery" : "Pause scenery",
          }),
        ).toBeVisible();
        for (const [id, bottle] of [
          ["nox", "amber"],
          ["eternal", "rose"],
          ["hemera", "citrus"],
        ]) {
          await page
            .locator("#" + id)
            .evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
          await expect(panel).toHaveAttribute("data-bottle", bottle);
        }
        await page.emulateMedia({ reducedMotion: "reduce" });
        await expect(panel.locator("canvas")).toHaveCount(0);
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await expect(panel.locator("canvas.landscape")).toBeVisible();
        await expect(panel.locator(".render canvas")).toHaveCount(0);
        await expect(
          page.getByRole("link", { name: "Find my scent" }),
        ).toBeVisible();
        await page.reload();
        await expect(canvas).toHaveCount(1, { timeout: 15000 });
      },
    );
  }
}

for (const width of widths) {
  test(`Shop, story and chapter links stay legible through twilight at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 360 ? 740 : 900 });
    await page.goto("/");
    await expect(page.locator(".render.ready canvas")).toBeVisible({
      timeout: 15000,
    });
    await page.getByRole("button", { name: "Pause scenery" }).click();
    const panel = page.locator(".panorama");
    for (const [fraction, time, title] of [
      [0.25, 0.25, "Hemera"],
      [0.34, 0.34, "First Light breaking away"],
      [0.35, 0.35, "Twilight heading"],
      [0.375, 0.375, "Gold current"],
      [0.455, 0.455, "Rose Meridian forming"],
      [0.48, 0.48, "Eternal approaching"],
      [0.5, 0.5, "Eternal"],
      [0.52, 0.524, "Eternal departing"],
      [0.416, 0.416, "Returning to daylight"],
      [0.418, 0.418, "Entering twilight"],
      [0.58, 0.596, "Rose Meridian breaking away"],
      [0.625, 0.65, "Silver current"],
      [0.705, 0.746, "Amber Hour forming"],
      [0.75, 0.8, "Nox"],
    ] as const) {
      await page.locator(".journey").evaluate(
        (el, progress) =>
          scrollTo({
            top: (el.clientHeight - innerHeight) * progress,
            behavior: "instant",
          }),
        fraction,
      );
      await expect
        .poll(() =>
          panel.evaluate((el) =>
            parseFloat(el.style.getPropertyValue("--time")),
          ),
        )
        .toBeCloseTo(time, 3);
      if (fraction === 0.455 || fraction === 0.705) {
        await expect(panel).toHaveAttribute("data-morph", "");
      }
      if (fraction >= 0.48 && fraction <= 0.56) {
        await expect(panel).toHaveAttribute("data-bottle", "rose");
        await expect(panel).not.toHaveAttribute("data-morph", "");
      }
      await captureLayout(page, title);
      await checkContrast(page, title);
    }
  });
}

async function checkContrast(page: Page, title: string) {
  // Sample the composited scenery beneath the text, including the moving water.
  const background = await page.screenshot({
    animations: "disabled",
    style:
      "nav a, .story-copy p, .next-moment, #eternal h2 { -webkit-text-fill-color: transparent; text-shadow: none }",
  });
  const ratios = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = "data:image/png;base64," + png;
    await image.decode();
    const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d");
    if (!ctx) throw new Error("Cannot sample the landscape");
    ctx.drawImage(image, 0, 0);
    const luminance = (x: number, y: number) => {
      const [r, g, b] = Array.from(
        ctx.getImageData(x, y, 1, 1).data,
        (channel) => {
          const c = channel / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        },
      );
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const results: Record<string, number> = {};
    const header = document.querySelector("header")?.offsetHeight ?? 0;
    for (const el of document.querySelectorAll(
      "nav a:first-child, .story-copy p, .next-moment, #eternal h2",
    )) {
      const { x, y, width, height } = el.getBoundingClientRect();
      if (
        !width ||
        y + height > innerHeight ||
        (!el.closest("nav") && y < header) ||
        !el.contains(
          document.elementFromPoint(x + width / 2, y + height / 2),
        ) ||
        getComputedStyle(el).opacity !== "1"
      )
        continue;
      ctx.fillStyle = getComputedStyle(el).color;
      ctx.fillRect(0, 0, 1, 1);
      const ink = luminance(0, 0);
      const under = luminance(x + width / 2, y + height / 2);
      results[el.textContent ?? el.tagName] =
        (Math.max(under, ink) + 0.05) / (Math.min(under, ink) + 0.05);
    }
    return results;
  }, background.toString("base64"));
  expect(ratios).toHaveProperty("Shop");
  if (title === "Twilight heading" && page.viewportSize()?.width === 360) {
    expect(Object.keys(ratios)).toContain(
      await page.locator("#eternal h2").textContent(),
    );
  }
  if (["Hemera", "Eternal", "Nox"].includes(title)) {
    const paragraph = await page
      .locator("#" + title.toLowerCase() + " .story-copy p")
      .innerText();
    expect(Object.keys(ratios)).toContain(paragraph);
  }
  for (const [text, ratio] of Object.entries(ratios))
    expect.soft(ratio, title + " · " + text).toBeGreaterThanOrEqual(4.5);
}

test("landscape motion controls and the bottle clear the copy at 200% zoom", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.locator(".render.ready canvas")).toBeVisible({
    timeout: 15000,
  });
  await page.evaluate(() => {
    document.documentElement.style.zoom = "2";
  });
  await expect(
    page.getByRole("button", { name: "Pause scenery" }),
  ).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const title = document
          .querySelector(".story-copy")
          ?.getBoundingClientRect();
        const dial = document.querySelector(".orbit")?.getBoundingClientRect();
        return (
          !!title &&
          !!dial &&
          title.right <= dial.left + 30 &&
          dial.bottom <= innerHeight
        );
      }),
    )
    .toBe(true);
  await page.evaluate(() => {
    document.documentElement.style.zoom = "";
  });
  await page.setViewportSize({ width: 720, height: 450 });
  const pause = await page
    .getByRole("button", { name: "Pause scenery" })
    .boundingBox();
  expect(pause?.x).toBeGreaterThan(360);
});

test("phone handoffs keep the entire stream and rebuilding cap in frame", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  await expect(page.locator(".render.ready canvas")).toHaveCount(1, {
    timeout: 15000,
  });
  const orbit = page.locator(".orbit");
  for (const fraction of [0.375, 0.44, 0.47, 0.625, 0.69, 0.72, 0.625, 0.375]) {
    await page.locator(".journey").evaluate(
      (el, p) =>
        scrollTo({
          top: (el.clientHeight - innerHeight) * p,
          behavior: "instant",
        }),
      fraction,
    );
    await expect
      .poll(() =>
        page
          .locator(".panorama")
          .evaluate((el) => Number(el.style.getPropertyValue("--time"))),
      )
      .toBeCloseTo(fraction > 0.5 ? 1.2 * fraction - 0.1 : fraction, 3);
    await expect(orbit).toHaveCSS("opacity", "1");
    await expect(orbit).toBeInViewport({ ratio: 1 });
    if (fraction === 0.375 || fraction === 0.625) {
      const opacity = await orbit
        .locator(".dial")
        .evaluate((dial) => Number(getComputedStyle(dial).opacity));
      expect(opacity).toBeLessThan(0.2);
    }
  }
});

test("saved and system Reduced show Finder questions immediately", async ({
  page,
}) => {
  await page.goto("/finder");
  const mode = page.getByRole("combobox", { name: "Motion", exact: true });
  await expect(mode).toBeEnabled();
  await mode.selectOption("reduced");
  await page.reload();
  await expect(mode).toBeEnabled();
  await expect(mode).toHaveValue("reduced");
  await expectImmediateQuestion(page);
  await mode.selectOption("full");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(mode).toBeDisabled();
  await expectImmediateQuestion(page);
});

async function expectImmediateQuestion(page: Page) {
  const next = page.getByRole("button", { name: "Next", exact: true });
  await expect(next).toBeEnabled();
  const firstFrame = await next.evaluate((button) => {
    if (!(button instanceof HTMLButtonElement))
      throw new Error("Missing Next button");
    const previous = document.querySelector("#question");
    return new Promise<number[]>((resolve) => {
      const observer = new MutationObserver(() => {
        const title = document.querySelector("#question");
        if (!title?.parentElement || title === previous) return;
        observer.disconnect();
        const style = getComputedStyle(title.parentElement);
        resolve([
          Number(style.opacity),
          style.transform === "none" ? 0 : new DOMMatrix(style.transform).m42,
        ]);
      });
      observer.observe(document.body, { childList: true, subtree: true });
      button.click();
    });
  });
  expect(firstFrame).toEqual([1, 0]);
  await expect(page.locator("#question")).toBeFocused();
}

test("page transitions respect motion preferences and the saved switch", async ({
  page,
}) => {
  await page.goto("/fragrances");
  const toggle = page.getByRole("switch", { name: "Page transitions" });
  await expect(toggle).toBeChecked();
  await page.evaluate(() => {
    document.addEventListener("animationstart", (event) => {
      if (event.animationName === "eclipse-reveal")
        document.body.dataset.played = "yes";
    });
  });
  const finder = page.getByRole("link", {
    name: "Fragrance Finder",
    exact: true,
  });
  await finder.click();
  await expect(page.locator("body")).toHaveAttribute("data-played", "yes");
  await toggle.click();
  await page.reload();
  await expect(toggle).not.toBeChecked();
  await page.getByRole("link", { name: "Shop", exact: true }).click();
  await expect(page).toHaveURL(/\/fragrances$/);
  await expect(page.locator(".eclipse")).toHaveCount(0);
  await toggle.click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(toggle).toBeDisabled();
  await finder.click();
  await expect(page).toHaveURL(/\/finder$/);
  await expect(page.locator(".eclipse")).toHaveCount(0);
});

test("page transitions can be disabled when saving preferences is blocked", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "hn-page-transitions" || key === "hn-experience")
        throw new Error("Storage unavailable");
      save.call(this, key, value);
    };
  });
  await page.goto("/finder");
  const toggle = page.getByRole("switch", { name: "Page transitions" });
  await expect(toggle).toBeChecked();
  const choice = page.getByRole("combobox", { name: "Motion", exact: true });
  await choice.selectOption("simplified");
  await toggle.click();
  await page.getByRole("link", { name: "Shop", exact: true }).click();
  await expect(page).toHaveURL(/\/fragrances$/);
  await expect(toggle).not.toBeChecked();
  await expect(choice).toHaveValue("simplified");
});

test("Finder rejects foreign writes and unknown answers", async ({
  request,
  baseURL,
}) => {
  const path = "/api/v1/finder";
  const headers = { Origin: baseURL ?? "", "X-HN-Request": "1" };
  expect((await request.post(path, { data: {} })).status()).toBe(403);
  expect(
    (
      await request.post(path, {
        headers: { ...headers, Origin: "https://example.test" },
        data: {},
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post(path, {
        headers,
        data: { mood: "CALM", role: "ADMIN" },
      })
    ).status(),
  ).toBe(422);
  const res = await request.post(path, { headers, data: { maxPrice: 0 } });
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ data: [] });
  const spec = await (await request.get("/api/v1/openapi.json")).json();
  expect(spec.paths["/finder"].post).toMatchObject({
    security: [],
    requestBody: { required: true },
    responses: { 200: {}, 403: {}, 422: {}, 429: {} },
  });
});

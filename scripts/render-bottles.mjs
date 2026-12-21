// Offline studio renders. Serve only the local model modules to an isolated browser tab.
import "./local.mjs";
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import ts from "typescript";

const modules = new Map();
for (const file of ["caps", "glass", "designs", "model", "studio"]) {
  const source = await readFile("src/scene/" + file + ".ts", "utf8");
  modules.set(
    "/" + file,
    ts.transpileModule(source, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
      },
    }).outputText,
  );
}
for (const file of ["three.module.js", "three.core.js"])
  modules.set(
    "/" + file,
    await readFile("node_modules/three/build/" + file, "utf8"),
  );
modules.set(
  "/rounded",
  await readFile(
    "node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js",
    "utf8",
  ),
);
const fonts = new Map();
for (const style of ["normal", "italic"]) {
  fonts.set(
    "/" + style,
    await readFile(
      "node_modules/@fontsource-variable/cormorant-garamond/files/cormorant-garamond-latin-wght-" +
        style +
        ".woff2",
    ),
  );
}
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.error(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text());
  });
  await page.route("**/*", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/")
      return route.fulfill({
        contentType: "text/html",
        body: '<script type="importmap">{"imports":{"three":"/three.module.js","three/addons/geometries/RoundedBoxGeometry.js":"/rounded"}}</script>',
      });
    if (fonts.has(path))
      return route.fulfill({
        contentType: "font/woff2",
        body: fonts.get(path),
      });
    const body = modules.get(path);
    return body
      ? route.fulfill({ contentType: "text/javascript", body })
      : route.abort();
  });
  await page.goto("http://localhost/");
  const renders = await page.evaluate(async (requested) => {
    const T = await import("/three.module.js");
    const { bottle, disposeBottle } = await import("/model");
    const { designs } = await import("/designs");
    const keys = [...Object.keys(designs), "flacon"];
    for (const key of requested)
      if (!keys.includes(key)) throw new Error("Unknown bottle key");
    for (const style of ["normal", "italic"]) {
      const face = new FontFace(
        "Cormorant Garamond Variable",
        "url(/" + style + ")",
        { style, weight: "300 700" },
      );
      document.fonts.add(await face.load());
    }
    const { studio } = await import("/studio");
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setSize(900, 900);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    const camera = new T.OrthographicCamera(-2.2, 2.2, 2.2, -2.2, 0.1, 30);
    camera.position.set(0, 0.8, 10);
    camera.lookAt(0, 0, 0);
    const scene = new T.Scene();
    scene.environment = studio();
    scene.environmentIntensity = 1.45;
    const key = new T.DirectionalLight("#fff7e5", 2);
    key.position.set(-4, 6, 3);
    scene.add(key, new T.HemisphereLight("#fff4de", "#efd3a5", 0.82));
    const result = [];
    for (const finish of requested.length ? requested : keys) {
      const model =
        finish === "flacon"
          ? bottle("citrus", {
              maker: designs.citrus.house,
              name: designs.citrus.name,
            })
          : bottle(finish);
      scene.add(model);
      renderer.render(scene, camera);
      const url = renderer.domElement.toDataURL("image/webp", 0.96);
      result.push([finish, url]);
      scene.remove(model);
      disposeBottle(model);
    }
    scene.environment.dispose();
    renderer.dispose();
    return result;
  }, process.argv.slice(2));
  for (const [finish, url] of renders) {
    if (!/^data:image\/webp;base64,/.test(url))
      throw new Error("WebP unavailable");
    const bytes = Buffer.from(url.split(",")[1], "base64");
    if (bytes.length < 4500) throw new Error("Empty render");
    await writeFile("public/art/" + finish + ".webp", bytes);
    console.log(finish, bytes.length);
  }
} finally {
  await browser.close();
}

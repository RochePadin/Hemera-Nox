# Hemera Nox · Bottle portraits

Each fragrance uses one [approved image key](../src/contracts/catalog.ts) across sizes and collections. [The registry](../src/scene/designs.ts) sets the reference house, name, glass dimensions and liquid tint. The homepage keeps First Light, Rose Meridian and Amber Hour in that order.

## Phase 13 designs

The six designs follow the house’s approved bottle studies and [Phase 13 art direction](superpowers/specs/2026-12-20-phase-13-design.md#approved-visual-directions). Each mesh and portrait is original work for this project. No external models, textures, AI image assets or paid services are required.

| Portrait | House | Glass and cap |
| --- | --- | --- |
| [Solar Veil](../public/art/solar.webp) | Hemera Nox | Honey pear profile, pleated gold fan and amber hinge bead |
| [Iris Halo](../public/art/iris.webp) | Hemera Nox | Stepped lilac shoulders, ribbed edges and a four-point star in a silver ring |
| [Midnight Oud](../public/art/oud.webp) | Hemera Nox | Faceted blue glass tapering toward the foot and a star on a sapphire stopper |
| [Pomelo Cove](../public/art/cove.webp) | Isla Clara | Rounded coral glass with a scalloped ivory shell and pearl |
| [Palm Rain](../public/art/palm.webp) | Isla Clara | Green glass with a curved waist and a folded jade leaf with a gold vein |
| [Vinyl Smoke](../public/art/vinyl.webp) | Studio Sombra | Wide garnet glass with bevelled corners, lacquer discs and a brass ring |

The [model](../src/scene/model.ts) builds inset liquid and glass surfaces. The [caps](../src/scene/caps.ts) use folded surfaces, cut profiles, extruded stars and metallic details. [Shaders](../src/scene/glass.ts) approximate the reflections and liquid depth. The [studio](../src/scene/studio.ts) draws its reflection map on a local canvas. The [catalog backgrounds](../src/app/catalog.css) combine original gradients with the existing local dawn landscape and leaf shadows. The still overlays the current maker and name in HTML. The viewer draws them on the curved label with the same local Cormorant Garamond typeface.

## Regenerate selected portraits

Follow the [local workflow](Architecture.md#local-workflow) and use the existing Chrome installation. Run these commands sequentially from the repository root.

```powershell
.\scripts\local.ps1
pnpm.cmd test designs.test.ts
node scripts/render-bottles.mjs solar iris oud cove palm vinyl
pnpm.cmd test:e2e commerce.spec.ts --grep "3D product|twelve distinct"
pnpm.cmd test:visual
```

The [renderer](../scripts/render-bottles.mjs) checks all requested keys before output. Playwright serves only local modules and fonts to the offline tab. The camera and lighting match the initial product view. Each output is a transparent 900 × 900 WebP. Omitting the keys replaces all twelve portraits and the labelled First Light account poster. Inspect the outputs on light and dark backgrounds before committing.

On 20 December 2026, the six new portraits totalled 421,832 encoded bytes on disk. Chrome decoded all six at 900 × 900. They load on catalog and product surfaces. The homepage panorama still requests only the three original signature portraits.

## Verification

- [Mesh tests](../src/scene/designs.test.ts) compare bounds and silhouette samples across all twelve models and check that the label faces the camera in front of the liquid.
- [Commerce tests](../tests/e2e/commerce.spec.ts) follow the image key through the shelf, Finder, comparison, recommendations, wishlist and product inspection. With Reduced motion, select both 50 ml and 30 ml, rotate the bottle and lose the WebGL context. The matching still, SKU, purchase action and keyboard focus must survive.
- The visual run attaches [cold artwork and foreground timing](../tests/e2e/discovery.spec.ts) to its report. A fresh Chrome context scrolls the production homepage for ten seconds at 1366 × 768. The attachment includes the browser, renderer, device pixel ratio, frame intervals and WebGL submissions per second. Compare against the [3D delivery targets](Architecture.md#3d-delivery). Software rendering cannot establish physical GPU performance. The 3 MB limit counts encoded art responses and excludes scripts and fonts. Geometry, label textures and environment maps are generated locally.

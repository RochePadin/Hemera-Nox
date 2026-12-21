import { expect, it, vi } from "vitest";
import { images } from "@/contracts/catalog";
import {
  Box3,
  type BufferGeometry,
  DirectionalLight,
  Material,
  Mesh,
  Points,
  Raycaster,
  Vector3,
} from "three";
import { bottle, disposeBottle } from "./model";
import { particles } from "./particles";
import {
  designs,
  house,
  travel,
  pose,
  bottleScale,
  light,
  eventAt,
  dissolve,
  current,
} from "./designs";

it("crossfades the sky, wildlife and sound without a gap", () => {
  expect(light(0.25)).toEqual({ day: 1, dusk: 0, night: 0 });
  expect(light(0.5)).toEqual({ day: 0, dusk: 1, night: 0 });
  expect(light(0.8)).toEqual({ day: 0, dusk: 0, night: 1 });
  for (let i = 0; i < 1000; i++) {
    const t = i / 1000;
    const { day, dusk, night } = light(t);
    expect(day + dusk + night).toBeCloseTo(1);
    expect(Math.abs(light(t + 0.001).dusk - dusk)).toBeLessThan(0.01);
  }
});

it("spaces visible background events five to ten seconds apart", () => {
  let last = 0;
  for (let i = 1; i < 1200; i++) {
    const s = i / 10;
    if (eventAt(s).age === 0) {
      expect(s - last).toBeGreaterThanOrEqual(5);
      expect(s - last).toBeLessThanOrEqual(10);
      last = s;
    }
  }
  expect(last).toBeGreaterThan(110);
});

it("builds each bottle alongside its heading and holds it through the reading position", () => {
  for (const [body, cap] of [
    [0.455, 0.47],
    [0.746, 0.764],
  ]) {
    const glass = dissolve(current(body)).solid;
    expect(glass).toBeGreaterThan(0.5);
    expect(glass).toBeLessThan(0.8);
    const rings = dissolve(current(cap)).solid;
    expect(rings).toBeGreaterThan(glass);
    expect(rings).toBeLessThan(1);
  }
  const stops = [
    [0, 0],
    [0.25, 0],
    [0.31, 0],
    [0.48, 1],
    [0.5, 1],
    [0.524, 1],
    [0.572, 1],
    [0.776, 2],
    [0.8, 2],
    [1, 2],
  ];
  for (const [time, index] of [...stops, ...stops.toReversed()]) {
    expect(dissolve(current(time))).toEqual({ index, solid: 1 });
  }
  expect(current(0.375)).toBeCloseTo(0.5);
  expect(current(0.65)).toBeCloseTo(1.5);
});

it("keeps the base until the end of the breakup and reforms the cap last", () => {
  for (const start of [0, 1]) {
    expect(dissolve(start).solid).toBe(1);
    expect(dissolve(start + 0.5).solid).toBe(0);
    expect(dissolve(start + 0.5).index).toBe(start + 1);
    expect(dissolve(start + 1).solid).toBe(1);
    expect(dissolve(start + 0.42).solid).toBeGreaterThan(0.08);
    expect(dissolve(start + 0.55).solid).toBe(0);
    expect(dissolve(start + 0.7).solid).toBeGreaterThan(0.15);
    expect(dissolve(start + 0.91).solid).toBeLessThan(0.94);
    let previous = 1;
    for (let i = 1; i <= 100; i++) {
      const { solid } = dissolve(start + i / 100);
      expect(Math.abs(previous - solid)).toBeLessThan(0.04);
      if (i <= 50) expect(solid).toBeLessThanOrEqual(previous);
      else expect(solid).toBeGreaterThanOrEqual(previous);
      previous = solid;
    }
  }
});

it("keeps a thin glass wall around the curved middle of Rose Meridian", () => {
  const model = bottle("rose");
  try {
    const ray = new Raycaster(new Vector3(3, -0.4, 0), new Vector3(-1, 0, 0));
    const walls = model.children.filter((object) => object instanceof Mesh);
    const [outside, inside] = ray.intersectObjects(walls);
    const width = new Box3().setFromObject(model).max.x;
    expect(outside.object.name).toBe("glass");
    expect(inside.distance - outside.distance).toBeGreaterThan(width * 0.05);
    expect(inside.distance - outside.distance).toBeLessThan(width * 0.13);
  } finally {
    disposeBottle(model);
  }
});

it("draws a distinct surface sample for each particle even at the lowest density", () => {
  const models = house.map((key) => bottle(key));
  const stream = particles(models);
  try {
    stream.frame(
      { value: 0.375, glint: 0, paused: false, visible: true },
      360,
      true,
      null,
    );
    const dust = stream.points.children.find(
      (child) => child instanceof Points,
    );
    if (!dust) throw new Error("Missing dust");
    const geometry: BufferGeometry = dust.geometry;
    for (const attribute of Object.values(geometry.attributes)) {
      const samples = new Set<string>();
      for (let i = 0; i < geometry.drawRange.count; i++) {
        samples.add(
          [attribute.getX(i), attribute.getY(i), attribute.getZ(i)].join(),
        );
      }
      expect(samples.size).toBeGreaterThan(geometry.drawRange.count * 0.98);
    }
  } finally {
    stream.dispose();
    models.forEach(disposeBottle);
  }
});

it("settles the light, glass, liquid and final flecks together in both directions", () => {
  const models = house.map((key) => bottle(key));
  const lamp = new DirectionalLight();
  const stream = particles(models);
  const head = { value: 0, glint: 0, paused: false, visible: true };
  function draw(t: number, now: number) {
    head.value = t;
    return stream.frame(head, 640, false, lamp, now);
  }
  const [flecks] = stream.points.children;
  try {
    if (!(flecks instanceof Points)) throw new Error("Missing flecks");
    for (const [start, approach, end] of [
      [0, 0.45, 0.5],
      [1000, 0.65, 0.5],
    ]) {
      draw(approach, start);
      expect(draw(end, start + 100)).toBe(true);
      draw(end, start + 179);
      expect(lamp.intensity).toBe(0);
      expect(draw(end, start + 560)).toBe(true);
      expect(models[1].visible).toBe(true);
      expect(lamp.intensity).toBeCloseTo(1.6);
      expect(models[1].sweep.value).toBeCloseTo(0.5);
      expect(models[1].slosh.value).toBeLessThan(0);
      expect(flecks.geometry.drawRange.count).toBe(340);
      expect(draw(end, start + 940)).toBe(false);
      expect(lamp.intensity).toBe(0);
      expect(models[1].slosh.value).toBe(0);
      expect(stream.points.visible).toBe(false);
    }
  } finally {
    stream.dispose();
    models.forEach(disposeBottle);
  }
});

it("settles only after a handoff stops and yields to scrolling, pause or hiding", () => {
  const models = house.map((key) => bottle(key));
  const stream = particles(models);
  const lamp = new DirectionalLight();
  const head = { value: 0, glint: 0, paused: false, visible: true };
  function draw(t: number, now: number) {
    head.value = t;
    return stream.frame(head, 640, false, lamp, now);
  }
  try {
    expect(draw(0.25, 0)).toBe(false);
    expect(draw(0.45, 100)).toBe(false);
    expect(draw(0.48, 200)).toBe(true);
    expect(draw(0.5, 220)).toBe(true);
    expect(draw(0.5, 600)).toBe(true);
    expect(stream.points.visible).toBe(true);
    expect(draw(0.51, 620)).toBe(false);
    expect(stream.points.visible).toBe(false);
    draw(0.74, 700);
    draw(0.8, 800);
    expect(draw(0.8, 1750)).toBe(false);
    expect(stream.points.visible).toBe(false);
    draw(0.65, 2000);
    draw(0.5, 2100);
    expect(draw(0.5, 2400)).toBe(true);
    head.paused = true;
    expect(draw(0.5, 2500)).toBe(false);
    expect(stream.points.visible).toBe(false);
    expect(lamp.intensity).toBe(0);
    expect(models[1].slosh.value).toBe(0);
    head.paused = false;
    draw(0.36, 2600);
    draw(0.25, 2700);
    head.visible = false;
    expect(draw(0.25, 2900)).toBe(false);
    head.visible = true;
    expect(draw(0.25, 3000)).toBe(false);
  } finally {
    stream.dispose();
    models.forEach(disposeBottle);
  }
});

it("keeps the original trilogy and twelve distinct portraits", () => {
  expect(images).toHaveLength(12);
  expect(house).toEqual(["citrus", "rose", "amber"]);
  expect(new Set(images.map((key) => designs[key].name)).size).toBe(12);
  expect(designs.palm.house).toBe("Isla Clara");
  expect(Object.keys(designs).sort()).toEqual([...images].sort());
  expect(house.map((k) => designs[k].name)).toEqual([
    "First Light",
    "Rose Meridian",
    "Amber Hour",
  ]);
  expect(bottleScale(30)).toBeLessThan(bottleScale(50));
  expect(bottleScale(500)).toBeLessThanOrEqual(1.05);
  const signatures = new Set<string>();
  const context = {
    fillRect() {},
    beginPath() {},
    lineTo() {},
    stroke() {},
    ellipse() {},
    clip() {},
    strokeRect() {},
    moveTo() {},
    quadraticCurveTo() {},
    fill() {},
    fillText() {},
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  vi.stubGlobal("document", {
    createElement: () => ({ getContext: () => context }),
  });
  try {
    for (const key of images) {
      const model = bottle(key, {
        name: designs[key].name,
        maker: designs[key].house,
      });
      try {
        const bounds = new Box3().setFromObject(model, true);
        expect(bounds.min.y).toBeCloseTo(-1.65, 1);
        expect(bounds.max.y).toBeGreaterThan(1.48);
        expect(bounds.max.y).toBeLessThan(1.88);
        expect(bounds.max.x).toBeLessThan(1.6);
        const materials = new Set<string>();
        model.traverse((object) => {
          if (object instanceof Mesh && object.material instanceof Material)
            materials.add(object.material.type);
        });
        expect([...materials]).toEqual(
          expect.arrayContaining([
            "MeshBasicMaterial",
            "ShaderMaterial",
            "MeshStandardMaterial",
          ]),
        );
        const ray = new Raycaster(
          new Vector3(0, -0.4, 3),
          new Vector3(0, 0, -1),
        );
        const hits = ray.intersectObject(model);
        expect(hits[0].object.name, key).toBe("label");
        expect(hits.map((hit) => hit.object.name)).toContain("liquid");
        const widths = [-1.2, -0.65, 0.13, 0.46].map((y) => {
          ray.set(new Vector3(3, y, 0), new Vector3(-1, 0, 0));
          const face = ray
            .intersectObject(model)
            .find((hit) => hit.object.name === "glass");
          if (!face) throw new Error("Missing glass on " + key);
          return face.point.x.toFixed(2);
        });
        signatures.add(widths.join());
      } finally {
        disposeBottle(model);
      }
    }
    expect(signatures.size).toBe(images.length);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("holds the three chapters and reverses continuously through balanced handoffs", () => {
  expect([0, 0.25, 0.5, 0.8, 1].map(travel)).toEqual([0, 0, 1, 2, 2]);
  for (const t of [0.375, 0.65]) {
    const position = travel(t);
    const outgoing = pose(Math.floor(position) - position);
    const incoming = pose(Math.ceil(position) - position);
    expect(outgoing.scale).toBeCloseTo(incoming.scale);
    expect(outgoing.x).toBeCloseTo(-incoming.x);
    expect(incoming.x).toBeGreaterThan(incoming.scale * 1.2);
  }
  const samples = Array.from({ length: 1001 }, (_, i) => travel(i / 1000));
  for (const [i, p] of samples.entries()) {
    if (i) expect(Math.abs(p - samples[i - 1])).toBeLessThan(0.011);
    const scales = house.map((_, j) => pose(j - p).scale);
    expect(Math.max(...scales)).toBeGreaterThan(0.68);
    expect(scales.filter(Boolean).length).toBeLessThanOrEqual(2);
  }
  expect(samples.toReversed()).toEqual(
    samples.map((_, i) => travel((1000 - i) / 1000)),
  );
});

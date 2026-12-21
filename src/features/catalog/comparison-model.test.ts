import { it, expect } from "vitest";
import type { Detail } from "@/contracts/catalog";
import { bottle, compare, change, actionFor } from "./comparison-model";

const rose = { id: crypto.randomUUID(), name: "Rose" };
const pearl: Detail = {
  id: crypto.randomUUID(),
  name: "Pearl",
  slug: "pearl",
  story: "Pearl",
  brand: {
    id: crypto.randomUUID(),
    name: "Moon",
    story: "Moon",
    slug: "moon",
    kind: "PARTNER",
  },
  imageKey: "rose",
  family: "FLORAL",
  intensity: "LIGHT",
  moods: ["CALM"],
  occasions: ["WORK"],
  collections: [],
  accords: [],
  notes: { top: [rose], heart: [rose], base: [] },
  available: true,
  fromPrice: 190000,
  variants: [
    {
      id: crypto.randomUUID(),
      sku: "PEARL-30",
      sizeMl: 30,
      concentration: "EDP",
      unitPrice: 190000,
      available: false,
    },
    {
      id: crypto.randomUUID(),
      sku: "PEARL-50",
      sizeMl: 50,
      concentration: "EDP",
      unitPrice: 290000,
      available: true,
    },
  ],
};
const iris: Detail = {
  ...pearl,
  id: crypto.randomUUID(),
  name: "Iris",
  occasions: [],
  notes: { top: [], heart: [], base: [rose] },
  variants: [
    {
      ...pearl.variants[1],
      id: crypto.randomUUID(),
      sku: "IRIS-50",
      unitPrice: 230000,
    },
  ],
};
const lost = { ...pearl, id: crypto.randomUUID(), name: "Missing" };
const picks = [
  bottle(pearl, "PEARL-30"),
  bottle(lost, "LOST"),
  bottle(iris, "IRIS-50"),
];

it("keeps the missing slot until replacement and updates an existing size in place", () => {
  const fourth = { ...iris, id: crypto.randomUUID() };
  expect(actionFor(picks, fourth.id, "NEW")).toBe("replace");
  expect(change(picks, bottle(fourth, "NEW"))).toBe(picks);
  expect(actionFor(picks, pearl.id, "PEARL-50")).toBe("update");
  const larger = change(picks, bottle(pearl, "PEARL-50"));
  expect(larger.map((p) => p.sku)).toEqual(["PEARL-50", "LOST", "IRIS-50"]);
  expect(
    change(larger, bottle(fourth, "NEW"), lost.id).map((p) => p.id),
  ).toEqual([pearl.id, fourth.id, iris.id]);
});

it("compares notes across public fragrances but ranks only their selected bottles", () => {
  const preferences = { occasion: "WORK", mood: "CALM" } as const;
  const catalog = [pearl, iris];
  const result = compare(picks, catalog, preferences);
  expect(result.canAdd).toBe(false);
  expect(result.missing).toEqual([picks[1]]);
  expect(result.shared.has(rose.id)).toBe(true);
  expect(result.match?.variant.sku).toBe("IRIS-50");
  const larger = change(picks, bottle(pearl, "PEARL-50"));
  expect(compare(larger, catalog, preferences).match?.variant.sku).toBe(
    "PEARL-50",
  );
  expect(compare(larger, catalog, { mood: "CALM" }).match?.variant.sku).toBe(
    "IRIS-50",
  );
  const retired = compare(change(picks, bottle(pearl, "OLD")), catalog, {
    occasion: "WORK",
  });
  expect(retired.columns[0].selected).toBeUndefined();
  expect(retired.multiple).toBe(true);
  expect(retired.match).toBeUndefined();
  const single = compare(larger, [pearl], preferences);
  expect(single.shared.size).toBe(0);
  expect(single.multiple).toBe(false);
  expect(single.match).toBeUndefined();
});

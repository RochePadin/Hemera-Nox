import { describe, expect, it } from "vitest";
import { z } from "zod";
import * as c from "../../../contracts/catalog";
import { matchingOperations, operations } from "../../../contracts/catalog-api";
import { catalogPaths } from "../../../contracts/openapi";
import { adjustedBalance, search, storefront, validPublication } from "./model";
import { recommend, relatedFragrances } from "../../../catalog/finder";
import { selectVariant } from "../../../catalog/variants";

function sample(): c.ManagedCatalog {
  const brandId = crypto.randomUUID();
  const id = crypto.randomUUID();
  const term = crypto.randomUUID();
  const reference = {
    name: "House",
    slug: "house",
    story: "Sample",
    archived: false,
  };
  const variants: c.Variant[] = [30, 50].map((sizeMl) => ({
    id: crypto.randomUUID(),
    fragranceId: id,
    archived: false,
    sku: "HN-" + sizeMl,
    sizeMl,
    concentration: "EDP",
    unitPrice: sizeMl * 10000,
  }));
  return {
    brands: [{ ...reference, id: brandId, kind: "HOUSE" }],
    collections: [{ ...reference, id: term }],
    notes: [{ id: term, name: "Rose" }],
    accords: [{ id: term, name: "Floral" }],
    fragrances: [
      {
        id,
        brandId,
        slug: "sample",
        name: "Sample",
        story: "Story",
        status: "PUBLISHED",
        collectionIds: [term],
        accordIds: [term],
        notes: { top: [term], heart: [term], base: [term] },
        imageKey: "rose",
        family: "FLORAL",
        intensity: "LIGHT",
        moods: ["CALM"],
        occasions: ["WORK"],
      },
    ],
    variants,
    inventory: variants.map((v, i) => ({
      variantId: v.id,
      sku: v.sku,
      onHand: i * 6,
      low: !i,
      lowStockThreshold: 5,
    })),
  };
}

it("chooses by price and Variant ID even when candidates arrive out of order", () => {
  const [source] = storefront(sample()).products;
  const [sold, stocked] = source.variants;
  const [lower, higher] = [sold.id, stocked.id].sort();
  const first = { ...stocked, id: lower };
  const other = { ...stocked, id: higher, sku: "HN-75", sizeMl: 75 };
  const variants = [other, first, { ...sold, id: crypto.randomUUID() }];
  const candidate = { ...source, id: crypto.randomUUID(), variants };
  expect(selectVariant(variants)?.selected).toBe(first);
  expect(selectVariant(variants, sold.sku)?.selected).toEqual(variants[2]);
  for (const sku of ["", "UNKNOWN", [first.sku, other.sku]]) {
    expect(selectVariant(variants, sku)?.selected).toBeUndefined();
  }
  const shelf = search([candidate], c.filters.parse({})).data[0];
  expect(shelf).toMatchObject({
    card: { fromPrice: sold.unitPrice },
    variant: first,
  });
  expect(recommend([candidate], {})[0].variant).toEqual(first);
  expect(relatedFragrances(source, [candidate])[0].variant).toEqual(first);
  expect(variants[0]).toBe(other);
});

describe("fragrance finder", () => {
  it("uses one in-stock size, a hard budget and only the matched preferences", () => {
    const { products } = storefront(sample());
    expect(recommend(products, { maxPrice: 499999 })).toEqual([]);
    const [match] = recommend(products, {
      family: "FLORAL",
      mood: "CALM",
      occasion: "WORK",
      intensity: "LIGHT",
      maxPrice: 500000,
    });
    expect(match).toMatchObject({
      score: 8,
      variant: { sku: "HN-50", unitPrice: 500000 },
      fragrance: { fromPrice: 500000 },
    });
    expect(match.reasons).toHaveLength(4);
    expect(
      recommend(products, { mood: "CALM", intensity: "BOLD" })[0].score,
    ).toBe(2);
    expect(recommend(products, { family: "FLORAL" })[0].score).toBe(3);
    expect(c.finderMatches.parse([match])).toEqual([match]);
    for (const bad of [
      { maxPrice: -1 },
      { maxPrice: 100000001 },
      { maxPrice: "5" },
      { family: "" },
      { role: "ADMIN" },
    ])
      expect(c.finderInput.safeParse(bad).success).toBe(false);
  });
  it("orders ties by price then ID and explains a neutral top three", () => {
    const p = storefront(sample()).products[0];
    const ids = Array.from({ length: 4 }, () => crypto.randomUUID()).sort();
    const rows = ids.map((id, i) => ({
      ...p,
      id,
      variants: [{ ...p.variants[1], unitPrice: i === 3 ? 100 : 200 }],
    }));
    const ranked = recommend(rows.toReversed(), {});
    expect(ranked.map((m) => m.fragrance.id)).toEqual([ids[3], ids[0], ids[1]]);
    expect(ranked[0].reasons[0]).toMatch(/price and availability/i);
    expect(recommend(rows, { family: "WOODY" })).toEqual(ranked);
    expect(
      recommend(
        rows.map((row) => ({ ...row, variants: [] })),
        {},
      ),
    ).toEqual([]);
  });
});

describe("fragrance recommendations", () => {
  const source = storefront(sample()).products[0];
  function scent(id: string, ...collections: string[]): c.Detail {
    return {
      ...source,
      id,
      collections: collections.map((slug) => ({
        ...source.collections[0],
        slug,
      })),
      family: "FRESH",
      notes: { top: [], heart: [], base: [] },
      accords: [],
    };
  }

  it("requires scent overlap, counts a repeated note once and selects the available SKU", () => {
    const rose = { ...scent("rose"), notes: source.notes };
    const floral = {
      ...scent("floral"),
      family: source.family,
      accords: source.accords,
    };
    const accord = { ...scent("accord"), accords: source.accords };
    const sold = { ...source, id: "sold", variants: [source.variants[0]] };
    const others = [source, sold, scent("unrelated"), accord, rose, floral];
    const matches = relatedFragrances(source, others);
    expect(matches.map((m) => m.fragrance.id)).toEqual([
      "floral",
      "rose",
      "accord",
    ]);
    expect(matches[1].reason).toMatch(/Rose/);
    expect(matches[2].reason).toMatch(/Floral/);
    expect(matches.map((m) => m.variant.sku)).toEqual([
      "HN-50",
      "HN-50",
      "HN-50",
    ]);
    expect(
      relatedFragrances(source, [source, sold, scent("unrelated")]),
    ).toEqual([]);
  });

  it("reserves the opposite collection even when the best match spans collections", () => {
    const day = { ...scent("day", "hemera", "eternal"), notes: source.notes };
    const night = { ...scent("night", "nox", "eternal"), notes: source.notes };
    const other: c.Detail = { ...scent("other", "nox"), family: "GOURMAND" };
    const products = [day, night, other];
    expect(relatedFragrances(day, products)).toMatchObject([
      { kind: "nox", fragrance: { id: "night" } },
    ]);
    expect(relatedFragrances(night, products)).toMatchObject([
      { kind: "hemera", fragrance: { id: "day" } },
    ]);
    expect(
      relatedFragrances(scent("centre", "eternal"), products),
    ).toMatchObject([
      { kind: "hemera", fragrance: { id: "day" } },
      { kind: "nox", fragrance: { id: "night" } },
    ]);
  });

  it("breaks profile ties by available price then ID and caps the shelf at three", () => {
    const options = ["d", "c", "b", "a"].map((id) => ({
      ...source,
      id,
      variants: [{ ...source.variants[1], unitPrice: id === "d" ? 100 : 200 }],
    }));
    for (const rows of [options, options.toReversed()])
      expect(
        relatedFragrances(source, rows).map((m) => m.fragrance.id),
      ).toEqual(["d", "a", "b"]);
  });

  it("uses intensity to rank a similar scent and keeps dual membership neutral", () => {
    const both = scent("both", "hemera", "nox");
    const light = scent("light", "nox");
    const bold: c.Detail = { ...scent("bold", "hemera"), intensity: "BOLD" };
    expect(relatedFragrances(both, [bold, light])).toMatchObject([
      { kind: "similar", fragrance: { id: "light" } },
      { kind: "similar", fragrance: { id: "bold" } },
    ]);
  });
});

describe("shop visibility and filters", () => {
  it("opens the cheapest available match while retaining the lower sold-out price", () => {
    const { products } = storefront(sample());
    const result = (input: unknown) =>
      search(products, c.filters.parse(input)).data[0];
    expect(result({})).toMatchObject({
      card: { fromPrice: 300000, available: true },
      variant: { sku: "HN-50", unitPrice: 500000 },
    });
    for (const filter of [
      { sizeMl: "30" },
      { inStock: "false" },
      { maxPrice: "300000" },
    ]) {
      expect(result(filter)).toMatchObject({
        card: { fromPrice: 300000, available: false },
        variant: { sku: "HN-30" },
      });
    }
    products[0].variants[0].available = true;
    expect(result({})).toMatchObject({ variant: { sku: "HN-30" } });
  });

  it("requires every predicate to match the same active SKU", () => {
    const { products } = storefront(sample());
    const list = (input: Record<string, string>) =>
      search(products, c.filters.parse(input));
    expect(list({ sizeMl: "30", inStock: "true" }).data).toHaveLength(0);
    expect(list({ sizeMl: "50", maxPrice: "300000" }).data).toHaveLength(0);
    expect(list({ q: "HOuse", inStock: "true" }).data[0].card).toMatchObject({
      fromPrice: 500000,
      available: true,
    });
    expect(
      list({ inStock: "false", maxPrice: "300000" }).data[0].card,
    ).toMatchObject({ available: false });
    expect(list({ page: "2", pageSize: "1" })).toMatchObject({
      data: [],
      meta: { total: 1, totalPages: 1 },
    });
    expect(list({ q: "%" }).data).toHaveLength(0);
  });

  it("excludes unpublished products, archived sources and private fields", () => {
    const data = sample();
    const detail = storefront(data).products[0];
    const operation = matchingOperations(["fragrances", detail.slug])[0];
    const unrated = {
      ...detail,
      ratingCount: 0,
      averageRating: null,
      distribution: [0, 0, 0, 0, 0],
    };
    expect(operation.response?.safeParse({ data: unrated }).success).toBe(true);
    expect(detail.variants[0]).not.toHaveProperty("onHand");
    data.variants[0].archived = true;
    expect(storefront(data).products[0].fromPrice).toBe(500000);
    data.brands[0].archived = true;
    expect(storefront(data).products).toHaveLength(0);
    data.brands[0].archived = false;
    for (const status of ["DRAFT", "ARCHIVED"] as const) {
      data.fragrances[0].status = status;
      expect(storefront(data).facets.notes).toEqual([]);
      expect(storefront(data).products).toEqual([]);
    }
  });

  it("requires complete scent metadata and a live variant, even when sold out", () => {
    const data = sample();
    const item = data.fragrances[0];
    data.inventory[1].onHand = 0;
    expect(validPublication(item, data)).toBe(true);
    expect(storefront(data).products[0].available).toBe(false);
    item.notes.heart = [];
    expect(validPublication(item, data)).toBe(false);
    item.notes.heart = item.notes.top;
    data.variants.forEach((v) => {
      v.archived = true;
    });
    expect(validPublication(item, data)).toBe(false);
  });
});

it("accepts only exact centavos and rejects invalid filter ranges or privileged updates", () => {
  expect(c.centavos("2450.09")).toBe(245009);
  expect(c.centavos("1.5")).toBe(150);
  for (const amount of ["", "-1", "3.141", "2e4"])
    expect(c.centavos(amount)).toBeNaN();
  expect(
    c.filters.safeParse({ minPrice: "101", maxPrice: "100" }).success,
  ).toBe(false);
  expect(c.filters.safeParse({ inStock: "yes" }).success).toBe(false);
  expect(c.variantPatch.safeParse({ sku: "CHANGED" }).success).toBe(false);
  expect(
    c.threshold.safeParse({ lowStockThreshold: 2, onHand: 0 }).success,
  ).toBe(false);
});

it("rejects stale balances, negative stock, overflow and empty movements", () => {
  expect(adjustedBalance(3, 3, -3)).toBe(0);
  expect(() => adjustedBalance(3, 2, 1)).toThrow();
  expect(() => adjustedBalance(3, 3, -4)).toThrow();
  expect(() => adjustedBalance(2147483647, 2147483647, 1)).toThrow();
  expect(
    c.adjustment.safeParse({
      delta: 0,
      reason: "Correction",
      expectedOnHand: 3,
    }).success,
  ).toBe(false);
});

it("describes the public and admin catalog routes without method collisions", () => {
  const paths = catalogPaths(z.strictObject({}));
  expect(operations).toHaveLength(75);
  expect(paths["/finder"].post).toMatchObject({
    security: [],
    responses: { 200: {}, 422: {}, 429: {} },
  });
  expect(
    Object.values(paths).flatMap((path) => Object.keys(path)),
  ).toHaveLength(75);
  expect(paths["/checkout"].post).toMatchObject({
    security: [{ session: [] }],
    responses: { 200: {}, 201: {}, 409: {} },
  });
  expect(paths["/cart"].get).toMatchObject({
    security: [{}, { guestCart: [] }, { session: [] }],
  });
  expect(
    matchingOperations(["cart", "items", "id"]).map((o) => o.method),
  ).toEqual(["PUT", "DELETE"]);
  expect(
    matchingOperations(["admin", "inventory", "id", "adjustments"]).map(
      (o) => o.method,
    ),
  ).toEqual(["POST"]);
  expect(paths["/admin/inventory"].get).toMatchObject({
    security: [{ session: [] }],
  });
  expect(paths["/fragrances"].get).toMatchObject({ security: [] });
});

import type { Card, Detail, Filters, ManagedCatalog, Product, PublicVariant, Term } from "../../../contracts/catalog";
import { selectVariant } from "../../../catalog/variants";

export class CatalogError extends Error {
  constructor(readonly code: string, message: string, readonly status = 409) {
    super(message);
  }
}

export function found<T>(value: T | undefined): T {
  if (value === undefined) throw new CatalogError("NOT_FOUND", "Item not found.", 404);
  return value;
}

export function page<T>(rows: T[], { page, pageSize }: { page: number; pageSize: number }) {
  const start = (page - 1) * pageSize;
  return {
    data: rows.slice(start, start + pageSize),
    meta: { page, pageSize, total: rows.length, totalPages: Math.ceil(rows.length / pageSize) },
  };
}

export function validPublication(product: Product, catalog: ManagedCatalog) {
  return catalog.brands.some(b => b.id === product.brandId && !b.archived) &&
    catalog.variants.some(v => v.fragranceId === product.id && !v.archived) &&
    product.collectionIds.every(id => catalog.collections.some(c => c.id === id && !c.archived)) &&
    [product.collectionIds, product.accordIds, product.moods, product.occasions,
      product.notes.top, product.notes.heart, product.notes.base].every(items => items.length > 0);
}

function visible<T extends { archived: boolean }>(rows: T[]) {
  return rows.filter(r => !r.archived).map(({ archived, ...rest }) => {
    void archived;
    return rest;
  });
}

export function storefront(data: ManagedCatalog) {
  const brands = visible(data.brands);
  const collections = visible(data.collections);
  const stock = new Map(data.inventory.map(s => [s.variantId, s.onHand]));
  const terms = (ids: string[], all: Term[]) => ids.map(id => found(all.find(t => t.id === id)));
  const products: Detail[] = [];
  for (const f of data.fragrances) {
    if (f.status !== "PUBLISHED") continue;
    const brand = brands.find(b => b.id === f.brandId);
    const selection = selectVariant(data.variants.filter(v => v.fragranceId === f.id && !v.archived)
      .map(({ id, sku, unitPrice, sizeMl, concentration }) => ({
        id, sku, unitPrice, sizeMl, concentration, available: (stock.get(id) ?? 0) > 0,
      })));
    if (!brand || !selection?.selected) continue;
    products.push({
      id: f.id, slug: f.slug, name: f.name, story: f.story, imageKey: f.imageKey,
      family: f.family, intensity: f.intensity, moods: f.moods, occasions: f.occasions,
      brand, collections: collections.filter(c => f.collectionIds.includes(c.id)),
      notes: {
        top: terms(f.notes.top, data.notes), heart: terms(f.notes.heart, data.notes),
        base: terms(f.notes.base, data.notes),
      },
      accords: terms(f.accordIds, data.accords), variants: selection.variants,
      fromPrice: selection.fromPrice, available: selection.selected.available,
    });
  }
  const distinct = <T>(values: T[]) => [...new Set(values)].sort();
  const byName = (a: Term, b: Term) => a.name.localeCompare(b.name, "en") || a.id.localeCompare(b.id);
  const allVariants = products.flatMap(p => p.variants);
  const facets = {
    notes: data.notes.filter(n => products.some(p => Object.values(p.notes).flat().some(t => t.id === n.id))).sort(byName),
    accords: data.accords.filter(a => products.some(p => p.accords.some(t => t.id === a.id))).sort(byName),
    families: distinct(products.map(p => p.family)),
    intensities: distinct(products.map(p => p.intensity)),
    concentrations: distinct(allVariants.map(v => v.concentration)),
    sizesMl: distinct(allVariants.map(v => v.sizeMl)).sort((a,b) => a-b),
    moods: distinct(products.flatMap(p => p.moods)), occasions: distinct(products.flatMap(p => p.occasions)),
  };
  return { brands: brands.sort(byName), collections: collections.sort(byName), products, facets };
}

export const matches = (value: string, q?: string) => !q || value.toLowerCase().includes(q.toLowerCase());

function matchingVariants(p: Detail, query: Filters) {
  return p.variants.filter(v =>
      (!query.concentration || query.concentration === v.concentration) &&
      (!query.sizeMl || query.sizeMl === v.sizeMl) &&
      v.unitPrice >= (query.minPrice ?? 0) && v.unitPrice <= (query.maxPrice ?? Infinity) &&
      (query.inStock === undefined || v.available === query.inStock));
}

export function search(products: Detail[], query: Filters) {
  const rows: {card: Card; variant: PublicVariant}[] = [];
  for (const p of products) {
    if ((!matches(p.name, query.q) && !matches(p.brand.name, query.q)) ||
      (query.brand && p.brand.slug !== query.brand) ||
      (query.collection && !p.collections.some(c => c.slug === query.collection)) ||
      (query.family && p.family !== query.family) || (query.intensity && p.intensity !== query.intensity) ||
      (query.noteId && !Object.values(p.notes).flat().some(t => t.id === query.noteId)) ||
      (query.accordId && !p.accords.some(t => t.id === query.accordId))) continue;
    const selection = selectVariant(matchingVariants(p, query));
    if (!selection?.selected) continue;
    const { selected: variant, fromPrice } = selection;
    const { id, slug, name, imageKey, family, intensity, brand } = p;
    const card = { id, slug, name, imageKey, family, intensity, brand,
      fromPrice, available: variant.available };
    rows.push({card, variant});
  }
  if (query.sort !== "newest") rows.sort(({card:a},{card:b}) => {
    const diff = query.sort === "name_asc" ? a.name.localeCompare(b.name, "en") :
      (a.fromPrice - b.fromPrice) * (query.sort === "price_asc" ? 1 : -1);
    return diff || a.id.localeCompare(b.id);
  });
  return page(rows, query);
}

export function adjustedBalance(current: number, expected: number, delta: number) {
  const next = current + delta;
  if (expected !== current || next < 0 || next > 2147483647) {
    throw new CatalogError("STALE_STOCK", "Check the latest balance and adjustment quantity.");
  }
  return next;
}

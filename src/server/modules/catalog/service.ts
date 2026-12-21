import type { Actor } from "../../auth/policy";
import { requireCapability } from "../../auth/policy";
import * as c from "../../../contracts/catalog";
import {
  CatalogError,
  found,
  matches,
  page,
  search,
  storefront,
} from "./model";
import { history, load, readCatalog, readStock } from "./repository";
import { db } from "../../db";
import { published } from "../commerce/review-repository";
import { publicReviewQuery } from "../../../contracts/reviews";
import { writeCatalog } from "./writes";
import { recommend, relatedFragrances } from "../../../catalog/finder";

export async function readStore() {
  return storefront(await readCatalog());
}

export async function receiptFragrances(items: { variantId: string }[]) {
  const catalog = await readCatalog();
  const purchased = new Set(items.map((item) => item.variantId));
  const links = new Map<string, string>();
  for (const product of storefront(catalog).products) {
    // A retired size still identifies a verified purchase of its fragrance.
    const variant = catalog.variants.find(
      (v) => v.fragranceId === product.id && purchased.has(v.id),
    );
    if (variant) links.set(variant.id, product.slug);
  }
  return links;
}

export function readFragrance(slug: string, query: unknown = {}) {
  const { page, pageSize, sort } = publicReviewQuery.parse(query);
  return db.transaction(
    async (tx) => {
      const { products } = storefront(await load(tx));
      const product = found(products.find((p) => p.slug === slug));
      const { summary, data } = await published(
        tx,
        product.id,
        page,
        pageSize,
        sort,
      );
      const total = summary.ratingCount;
      return {
        item: { ...product, ...summary },
        // Only the product page needs to rank the catalog.
        get recommendations() {
          return relatedFragrances(product, products);
        },
        reviews: {
          data: data.map((row) => ({
            ...row,
            createdAt: row.createdAt.toISOString(),
          })),
          meta: {
            page,
            pageSize,
            total,
            totalPages: Math.ceil(total / pageSize),
          },
        },
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export function stockOverview(actor: Actor | null) {
  requireCapability(actor, "inventory");
  return readStock();
}

export function manageStore(actor: Actor | null) {
  requireCapability(actor, "catalog");
  return readCatalog();
}

export async function movementPage(
  actor: Actor | null,
  variantId: string,
  query: unknown,
) {
  requireCapability(actor, "inventory");
  const { page, pageSize } = c.pageQuery.parse(query);
  const { data, total } = await history(
    c.id.parse(variantId),
    pageSize,
    (page - 1) * pageSize,
  );
  return {
    data,
    meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}

export async function catalogRequest(
  actor: Actor | null,
  method: string,
  path: string[],
  query: Record<string, string>,
  body: unknown,
) {
  const admin = path[0] === "admin";
  const [resource, key, child] = admin ? path.slice(1) : path;
  if (!admin) {
    if (resource === "fragrances" && key) {
      const { item, reviews } = await readFragrance(key, query);
      return child === "reviews" ? reviews : { data: item };
    }
    const store = await readStore();
    switch (resource) {
      case "finder":
        return { data: recommend(store.products, c.finderInput.parse(body)) };
      case "facets":
        return { data: store.facets };
      case "fragrances": {
        const { data, meta } = search(store.products, c.filters.parse(query));
        return { data: data.map((row) => row.card), meta };
      }
      case "brands":
        if (key)
          return { data: found(store.brands.find((b) => b.slug === key)) };
        return page(
          store.brands.filter((b) => matches(b.name, query.q?.trim())),
          c.searchQuery.parse(query),
        );
      case "collections":
        if (key)
          return { data: found(store.collections.find((b) => b.slug === key)) };
        return page(store.collections, c.pageQuery.parse(query));
      default:
        throw new CatalogError("NOT_FOUND", "Unknown resource.", 404);
    }
  }
  const operator = requireCapability(
    actor,
    resource === "inventory" ? "inventory" : "catalog",
  );
  if (method !== "GET")
    return {
      data: await writeCatalog(operator, method, resource, key, child, body),
    };
  if (child === "movements") return movementPage(operator, key, query);
  if (resource === "inventory") {
    const q = c.stockQuery.parse(query);
    const { inventory } = await stockOverview(operator);
    return page(
      inventory
        .filter(
          (s) =>
            matches(s.sku, q.q) &&
            (q.low === undefined || s.low === q.low) &&
            (q.archived === undefined || s.archived === q.archived),
        )
        .map(({ variantId, sku, onHand, lowStockThreshold, low }) => ({
          variantId,
          sku,
          onHand,
          lowStockThreshold,
          low,
        })),
      q,
    );
  }
  const data = await readCatalog();
  if (resource === "fragrances") {
    if (child === "variants") {
      found(data.fragrances.find((p) => p.id === key));
      const q = c.archivedQuery.parse(query);
      return page(
        data.variants.filter(
          (v) =>
            v.fragranceId === key &&
            (q.archived === undefined || q.archived === v.archived),
        ),
        q,
      );
    }
    if (key) return { data: found(data.fragrances.find((p) => p.id === key)) };
    const q = c.productQuery.parse(query);
    return page(
      data.fragrances.filter(
        (p) =>
          (!q.brandId || p.brandId === q.brandId) &&
          (!q.status || p.status === q.status) &&
          (matches(p.name, q.q) ||
            matches(
              data.brands.find((b) => b.id === p.brandId)?.name ?? "",
              q.q,
            )),
      ),
      q,
    );
  }

  if (resource === "brands" || resource === "collections") {
    const q = c.referenceQuery.parse(query);
    return page(
      data[resource].filter(
        (r) =>
          matches(r.name, q.q) &&
          (q.archived === undefined || q.archived === r.archived),
      ),
      q,
    );
  }
  if (resource === "notes" || resource === "accords") {
    const q = c.searchQuery.parse(query);
    return page(
      data[resource].filter((r) => matches(r.name, q.q)),
      q,
    );
  }
  throw new CatalogError("NOT_FOUND", "Unknown resource.", 404);
}

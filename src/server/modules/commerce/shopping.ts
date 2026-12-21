import { randomBytes } from "node:crypto";
import type { Actor } from "../../auth/policy";
import { authorize } from "../../auth/policy";
import { db } from "../../db";
import { CatalogError, found, page, storefront } from "../catalog/model";
import { load, type Tx } from "../catalog/repository";
import { pageQuery, type Card } from "../../../contracts/catalog";
import {
  quantity as quantitySchema,
  type Cart,
} from "../../../contracts/commerce";
import * as repo from "./shopping-repository";
import { hash, checkLine, makeQuote } from "./model";
import { quoteInput } from "../../../contracts/coupons";
import { byCode } from "./coupon-repository";
import { publishedRatings } from "./review-repository";

export function required(
  actor: Actor | null,
  role: Actor["role"] = "CUSTOMER",
) {
  if (!actor)
    throw new CatalogError("AUTH_REQUIRED", "Sign in to continue.", 401);
  if (authorize(actor, role) !== 200)
    throw new CatalogError(
      "FORBIDDEN",
      "This account cannot perform that action.",
      403,
    );
  return actor;
}
function guestDigest(token?: string) {
  return token && /^[0-9a-f]{64}$/.test(token) ? hash(token) : undefined;
}
function state(row: repo.Bottle): Cart["lines"][number]["state"] {
  return !row.live
    ? "UNAVAILABLE"
    : row.quantity > row.onHand
      ? "INSUFFICIENT"
      : "READY";
}
async function cart(tx: Tx, id?: string): Promise<Cart> {
  const rows = id ? await repo.lines(tx, id) : [];
  const lines = rows.map((row) => {
    const {
      variantId,
      fragranceId,
      name,
      sku,
      sizeMl,
      concentration,
      quantity,
      unitPrice,
    } = row;
    return {
      variantId,
      fragranceId,
      name,
      sku,
      sizeMl,
      concentration,
      quantity,
      unitPrice,
      state: state(row),
    };
  });
  return {
    lines,
    subtotal: lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0),
  };
}
export async function cartRequest(
  actor: Actor | null,
  token?: string,
  method = "GET",
  variantId?: string,
  amount?: number,
) {
  if (actor) required(actor);
  const write = method !== "GET",
    put = method === "PUT";
  return db.transaction(async (tx) => {
    const digest = guestDigest(token);
    let issued: string | undefined;
    const id = actor
      ? await repo.customerCart(tx, actor.id, write, put)
      : digest
        ? await repo.guestCart(tx, digest, write)
        : undefined;
    if (put) {
      const qty = quantitySchema.parse(amount);
      const row = found(await repo.bottle(tx, found(variantId), qty));
      checkLine(state(row));
      let cartId = id;
      if (!cartId) {
        if (actor) throw new Error("Cart creation failed");
        issued = randomBytes(32).toString("hex");
        cartId = await repo.newGuest(tx, hash(issued));
      }
      await repo.setQuantity(tx, cartId, row.variantId, qty);
      return { data: await cart(tx, cartId), issued };
    }
    if (method === "DELETE" && id) await repo.remove(tx, id, variantId);
    return { data: await cart(tx, id) };
  });
}

export async function mergeCart(actor: Actor | null, token?: string) {
  const owner = required(actor);
  return db.transaction(async (tx) => {
    const digest = guestDigest(token);
    const target = await repo.customerCart(tx, owner.id, true, !!digest);
    const guest = digest ? await repo.guestCart(tx, digest, true) : undefined;
    const reducedVariantIds: string[] = [];
    if (guest && target) {
      const previous = new Map(
        (await repo.lines(tx, target)).map((l) => [l.variantId, l.quantity]),
      );
      for (const line of await repo.lines(tx, guest)) {
        const combined = line.quantity + (previous.get(line.variantId) ?? 0);
        if (combined > 10) reducedVariantIds.push(line.variantId);
        await repo.setQuantity(
          tx,
          target,
          line.variantId,
          Math.min(10, combined),
        );
      }
      await repo.consumeGuest(tx, guest);
    }
    return { cart: await cart(tx, target), reducedVariantIds };
  });
}
export async function verifiedQuote(
  tx: Tx,
  rows: repo.Bottle[],
  code?: string | null,
  lock = false,
) {
  rows.forEach((row) => checkLine(state(row)));
  const coupon = code ? await byCode(tx, code, lock) : undefined;
  return { quote: makeQuote(rows, coupon), couponId: coupon?.id };
}
export async function quoteCart(actor: Actor | null, input: unknown = {}) {
  const owner = required(actor);
  const { couponCode } = quoteInput.parse(input);
  return db.transaction(
    async (tx) => {
      const cartId = await repo.customerCart(tx, owner.id);
      const rows = cartId ? await repo.lines(tx, cartId) : [];
      return (await verifiedQuote(tx, rows, couponCode)).quote;
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
export function comparisonCatalog(actor: Actor | null) {
  const customer = actor?.role === "CUSTOMER" ? required(actor) : null;
  return db.transaction(
    async (tx) => {
      const { products } = storefront(await load(tx));
      const ratings = new Map(
        (await publishedRatings(tx)).map((row) => [row.fragranceId, row]),
      );
      const saved = customer
        ? new Set((await repo.saved(tx, customer.id)).map((row) => row.id))
        : undefined;
      return products.map((product) => {
        const rating = ratings.get(product.id);
        return {
          ...product,
          ratingCount: rating?.ratingCount ?? 0,
          averageRating: rating?.averageRating ?? null,
          saved: saved?.has(product.id),
        };
      });
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function wishlist(actor: Actor | null, query: unknown = {}) {
  const owner = required(actor);
  const paging = pageQuery.parse(query);
  return db.transaction(
    async (tx) => {
      const items = await repo.saved(tx, owner.id);
      const store = storefront(await load(tx));
      const cards: Card[] = [];
      for (const { id } of items) {
        const p = store.products.find((p) => p.id === id);
        if (!p) continue;
        const {
          slug,
          name,
          imageKey,
          brand,
          family,
          intensity,
          available,
          fromPrice,
        } = p;
        cards.push({
          id,
          slug,
          name,
          imageKey,
          brand,
          family,
          intensity,
          available,
          fromPrice,
        });
      }
      return page(cards, paging);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
export async function isSaved(actor: Actor, fragranceId: string) {
  const owner = required(actor);
  return db.transaction(async (tx) =>
    (await repo.saved(tx, owner.id)).some((r) => r.id === fragranceId),
  );
}
export async function saveFragrance(
  actor: Actor | null,
  fragranceId: string,
  save: boolean,
) {
  const owner = required(actor);
  await db.transaction(async (tx) => {
    if (save)
      found(
        storefront(await load(tx)).products.find((p) => p.id === fragranceId),
      );
    await repo.setSaved(tx, owner.id, fragranceId, save);
  });
}

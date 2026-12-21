import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import * as t from "../../db/schema";
import type { Tx } from "../catalog/repository";
import { CatalogError } from "../catalog/model";
import type { Actor } from "../../auth/policy";

export async function lockActor(tx: Tx, actor: Actor) {
  const [live] = await tx
    .select({
      status: t.user.status,
      role: t.user.role,
      adminProfile: t.user.adminProfile,
    })
    .from(t.user)
    .where(eq(t.user.id, actor.id))
    .for("update");
  if (
    !live ||
    live.status !== "ACTIVE" ||
    live.role !== actor.role ||
    live.adminProfile !== actor.adminProfile
  )
    throw new CatalogError("FORBIDDEN", "This account is unavailable.", 403);
}
export async function customerCart(
  tx: Tx,
  userId: string,
  write = false,
  create = false,
) {
  if (create)
    await tx
      .insert(t.carts)
      .values({ userId })
      .onConflictDoNothing({ target: t.carts.userId });
  const query = tx.select().from(t.carts).where(eq(t.carts.userId, userId));
  const [row] = await (write ? query.for("update") : query);
  return row?.id;
}
export async function guestCart(tx: Tx, digest: string, write = false) {
  const query = tx
    .select()
    .from(t.carts)
    .where(
      and(eq(t.carts.guestDigest, digest), gt(t.carts.expiresAt, sql`now()`)),
    );
  const [row] = await (write ? query.for("update") : query);
  return row?.id;
}
export async function newGuest(tx: Tx, guestDigest: string) {
  const [cart] = await tx
    .insert(t.carts)
    .values({ guestDigest, expiresAt: sql`now()+interval '30 days'` })
    .returning();
  return cart.id;
}
export function setQuantity(
  tx: Tx,
  cartId: string,
  variantId: string,
  quantity: number,
) {
  return tx
    .insert(t.cartItems)
    .values({ cartId, variantId, quantity })
    .onConflictDoUpdate({
      target: [t.cartItems.cartId, t.cartItems.variantId],
      set: { quantity },
    });
}
export function remove(tx: Tx, cartId: string, variantId?: string) {
  return tx
    .delete(t.cartItems)
    .where(
      and(
        eq(t.cartItems.cartId, cartId),
        variantId ? eq(t.cartItems.variantId, variantId) : undefined,
      ),
    );
}
export function consumeGuest(tx: Tx, cartId: string) {
  return tx.delete(t.carts).where(eq(t.carts.id, cartId));
}

const selection = {
  variantId: t.variants.id,
  fragranceId: t.fragrances.id,
  name: t.fragrances.name,
  sku: t.variants.sku,
  concentration: t.variants.concentration,
  sizeMl: t.variants.sizeMl,
  unitPrice: t.variants.unitPrice,
  brandName: t.brands.name,
  brandId: t.brands.id,
  onHand: t.inventory.onHand,
  live: sql<boolean>`${t.brands.archivedAt} IS NULL AND ${t.fragrances.status}='PUBLISHED' AND ${t.variants.archivedAt} IS NULL`,
};
function bottles(
  tx: Tx,
  quantity: typeof t.cartItems.quantity | ReturnType<typeof sql<number>>,
) {
  return tx
    .select({ ...selection, quantity })
    .from(t.variants)
    .innerJoin(t.inventory, eq(t.inventory.variantId, t.variants.id))
    .innerJoin(t.fragrances, eq(t.fragrances.id, t.variants.fragranceId))
    .innerJoin(t.brands, eq(t.brands.id, t.fragrances.brandId));
}
export async function bottle(tx: Tx, id: string, quantity: number) {
  const [row] = await bottles(tx, sql<number>`${quantity}::int`).where(
    eq(t.variants.id, id),
  );
  return row;
}
export function lines(tx: Tx, id: string) {
  return bottles(tx, t.cartItems.quantity)
    .innerJoin(t.cartItems, eq(t.cartItems.variantId, t.variants.id))
    .where(eq(t.cartItems.cartId, id))
    .orderBy(asc(t.variants.id));
}
export type Bottle = Awaited<ReturnType<typeof lines>>[number];
export async function lockStock(tx: Tx, ids: string[]) {
  if (ids.length)
    await tx
      .select({ id: t.inventory.variantId })
      .from(t.inventory)
      .where(inArray(t.inventory.variantId, ids))
      .orderBy(t.inventory.variantId)
      .for("update");
}
export async function lockedLines(tx: Tx, id: string) {
  const before = await lines(tx, id);
  if (!before.length) return [];
  const ids = before.map((l) => l.variantId);
  await tx
    .select({ id: t.brands.id })
    .from(t.brands)
    .where(
      inArray(
        t.brands.id,
        before.map((l) => l.brandId),
      ),
    )
    .orderBy(t.brands.id)
    .for("share");
  await tx
    .select({ id: t.fragrances.id })
    .from(t.fragrances)
    .where(
      inArray(
        t.fragrances.id,
        before.map((l) => l.fragranceId),
      ),
    )
    .orderBy(t.fragrances.id)
    .for("share");
  await tx
    .select({ id: t.variants.id })
    .from(t.variants)
    .where(inArray(t.variants.id, ids))
    .orderBy(t.variants.id)
    .for("share");
  await lockStock(tx, ids);
  const after = await lines(tx, id);
  if (
    after.length !== before.length ||
    after.some(
      (l, i) =>
        l.brandId !== before[i].brandId ||
        l.fragranceId !== before[i].fragranceId,
    )
  )
    throw new CatalogError(
      "QUOTE_CHANGED",
      "The catalog changed. Review your cart.",
    );
  return after;
}
export function saved(tx: Tx, userId: string) {
  return tx
    .select({ id: t.wishlist.fragranceId })
    .from(t.wishlist)
    .where(eq(t.wishlist.userId, userId))
    .orderBy(desc(t.wishlist.createdAt), t.wishlist.fragranceId);
}
export function setSaved(
  tx: Tx,
  userId: string,
  fragranceId: string,
  save: boolean,
) {
  return save
    ? tx
        .insert(t.wishlist)
        .values({ userId, fragranceId })
        .onConflictDoNothing()
    : tx
        .delete(t.wishlist)
        .where(
          and(
            eq(t.wishlist.userId, userId),
            eq(t.wishlist.fragranceId, fragranceId),
          ),
        );
}

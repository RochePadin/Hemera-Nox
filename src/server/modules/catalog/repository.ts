import { asc, desc, eq, sql } from "drizzle-orm";
import type { ManagedCatalog } from "../../../contracts/catalog";
import { db } from "../../db";
import * as t from "../../db/schema";
import { found } from "./model";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function readCatalog() {
  return db.transaction(load, {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}

export function editCatalog<T>(work: (tx: Tx) => Promise<T>) {
  return db.transaction(async (tx) => {
    // Serialize cross-table publication checks for the single local store.
    await tx.execute(sql`select pg_advisory_xact_lock(8170042)`);
    return work(tx);
  });
}

function omitCreated<T extends { createdAt: Date }>({
  createdAt,
  ...value
}: T) {
  void createdAt;
  return value;
}

export async function load(tx: Tx): Promise<ManagedCatalog> {
  const brands = await tx
    .select()
    .from(t.brands)
    .orderBy(desc(t.brands.createdAt), t.brands.id);
  const collections = await tx
    .select()
    .from(t.collections)
    .orderBy(desc(t.collections.createdAt), t.collections.id);
  const products = await tx
    .select()
    .from(t.fragrances)
    .orderBy(desc(t.fragrances.createdAt), t.fragrances.id);
  const variants = await tx
    .select()
    .from(t.variants)
    .orderBy(desc(t.variants.createdAt), t.variants.id);
  const stock = await tx.select().from(t.inventory);
  const notes = await tx
    .select()
    .from(t.notes)
    .orderBy(desc(t.notes.createdAt), t.notes.id);
  const accords = await tx
    .select()
    .from(t.accords)
    .orderBy(desc(t.accords.createdAt), t.accords.id);
  const memberships = await tx.select().from(t.membership);
  const pyramid = await tx.select().from(t.pyramid).orderBy(t.pyramid.position);
  const blends = await tx.select().from(t.blend).orderBy(t.blend.position);
  return {
    brands: brands
      .map(omitCreated)
      .map(({ archivedAt, ...b }) => ({ ...b, archived: !!archivedAt })),
    collections: collections
      .map(omitCreated)
      .map(({ archivedAt, ...c }) => ({ ...c, archived: !!archivedAt })),
    notes: notes.map(({ id, name }) => ({ id, name })),
    accords: accords.map(({ id, name }) => ({ id, name })),
    fragrances: products.map(omitCreated).map(({ ...p }) => {
      const group = (stage: typeof t.pyramid.$inferSelect.stage) =>
        pyramid
          .filter((r) => r.fragranceId === p.id && r.stage === stage)
          .map((r) => r.noteId);
      return {
        ...p,
        collectionIds: memberships
          .filter((m) => m.fragranceId === p.id)
          .map((m) => m.collectionId),
        accordIds: blends
          .filter((m) => m.fragranceId === p.id)
          .map((m) => m.accordId),
        notes: {
          top: group("TOP"),
          heart: group("HEART"),
          base: group("BASE"),
        },
      };
    }),
    variants: variants
      .map(omitCreated)
      .map(({ archivedAt, ...v }) => ({ ...v, archived: !!archivedAt })),
    inventory: variants.map((v) => {
      const balance = found(stock.find((s) => s.variantId === v.id));
      return {
        ...balance,
        sku: v.sku,
        low: balance.onHand <= balance.lowStockThreshold,
      };
    }),
  };
}

export async function history(
  variantId: string,
  limit: number,
  offset: number,
) {
  return db.transaction(
    async (tx) => {
      found(
        (
          await tx
            .select()
            .from(t.inventory)
            .where(eq(t.inventory.variantId, variantId))
        )[0],
      );
      const condition = eq(t.movements.variantId, variantId);
      const total = await tx.$count(t.movements, condition);
      const records = await tx
        .select()
        .from(t.movements)
        .where(condition)
        .orderBy(desc(t.movements.createdAt), asc(t.movements.id))
        .limit(limit)
        .offset(offset);
      return { data: records, total };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function readStock() {
  const stock = await db
    .select({
      variantId: t.inventory.variantId,
      sku: t.variants.sku,
      archivedAt: t.variants.archivedAt,
      onHand: t.inventory.onHand,
      lowStockThreshold: t.inventory.lowStockThreshold,
    })
    .from(t.inventory)
    .innerJoin(t.variants, eq(t.inventory.variantId, t.variants.id))
    .orderBy(desc(t.variants.createdAt), t.variants.id);
  return {
    inventory: stock.map(({ archivedAt, ...row }) => ({
      ...row,
      low: row.onHand <= row.lowStockThreshold,
      archived: !!archivedAt,
    })),
  };
}

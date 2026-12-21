import { requireCapability, type Actor } from "../../auth/policy";
import { lockActor } from "../commerce/shopping-repository";
import { appendActivity } from "../commerce/activity-repository";
import { eq } from "drizzle-orm";
import * as c from "../../../contracts/catalog";
import * as t from "../../db/schema";
import { CatalogError, found, validPublication } from "./model";
import { adjust } from "./inventory";
import { editCatalog, load, type Tx } from "./repository";

const stageNames = { top: "TOP", heart: "HEART", base: "BASE" } as const;

export async function saveProduct(tx: Tx, input: c.Product) {
  const { id, notes, collectionIds, accordIds, ...fields } = input;
  await tx
    .insert(t.fragrances)
    .values({ id, ...fields })
    .onConflictDoUpdate({
      target: t.fragrances.id,
      set: fields,
    });
  await tx.delete(t.membership).where(eq(t.membership.fragranceId, id));
  await tx.delete(t.blend).where(eq(t.blend.fragranceId, id));
  await tx.delete(t.pyramid).where(eq(t.pyramid.fragranceId, id));
  if (collectionIds.length)
    await tx.insert(t.membership).values(
      collectionIds.map((collectionId) => ({
        collectionId,
        fragranceId: id,
      })),
    );
  if (accordIds.length)
    await tx.insert(t.blend).values(
      accordIds.map((accordId, position) => ({
        accordId,
        position,
        fragranceId: id,
      })),
    );
  const rows = c.stages.flatMap((key) =>
    notes[key].map((noteId, position) => ({
      noteId,
      position,
      stage: stageNames[key],
      fragranceId: id,
    })),
  );
  if (rows.length) await tx.insert(t.pyramid).values(rows);
}

export async function createVariant(
  tx: Tx,
  fragranceId: string,
  body: unknown,
) {
  const [v] = await tx
    .insert(t.variants)
    .values({ ...c.variant.parse(body), fragranceId })
    .returning();
  await tx.insert(t.inventory).values({ variantId: v.id });
  return v.id;
}

const archive = (value?: boolean) =>
  value === undefined ? {} : { archivedAt: value ? new Date() : null };

export async function writeCatalog(
  actor: Actor,
  method: string,
  resource: string,
  id: string,
  child: string | undefined,
  body: unknown,
) {
  requireCapability(actor, resource === "inventory" ? "inventory" : "catalog");
  return editCatalog(async (tx) => {
    await lockActor(tx, actor);
    const before = await load(tx);
    const creating = method === "POST";
    let key = creating ? crypto.randomUUID().toString() : id;
    let result: Exclude<keyof c.ManagedCatalog, "inventory">;
    switch (resource) {
      case "notes":
      case "accords": {
        const table = t[resource];
        result = resource;
        if (!creating) found(before[resource].find((r) => r.id === id));
        if (method === "DELETE") {
          await tx.delete(table).where(eq(table.id, id));
          await appendActivity(tx, {
            actor,
            category: "CATALOG",
            action: resource.toUpperCase() + "_DELETED",
            targetId: id,
          });
          return null;
        }
        const value = c.term.parse(body);
        if (creating) await tx.insert(table).values({ id: key, ...value });
        else await tx.update(table).set(value).where(eq(table.id, id));
        break;
      }
      case "brands":
      case "collections": {
        result = resource;
        const table = t[resource];
        if (creating) {
          const value = { id: key, ...c.reference.parse(body) };
          if (resource === "brands") await tx.insert(t.brands).values(value);
          else await tx.insert(t.collections).values(value);
        } else {
          const current = found(before[resource].find((r) => r.id === id));
          const { archived, ...fields } = c.referencePatch.parse(body);
          const house = "kind" in current && current.kind === "HOUSE";
          const core =
            resource === "collections" &&
            c.coreCollections.includes(current.slug);
          if (
            (house || core) &&
            (archived ||
              (fields.slug && fields.slug !== current.slug) ||
              (house && fields.name && fields.name !== current.name))
          ) {
            throw new CatalogError(
              "IN_USE",
              "The house and signature collections are protected.",
            );
          }
          await tx
            .update(table)
            .set({ ...fields, ...archive(archived) })
            .where(eq(table.id, id));
        }
        break;
      }
      case "fragrances": {
        if (child === "variants") {
          found(before.fragrances.find((f) => f.id === id));
          key = await createVariant(tx, id, body);
          result = "variants";
          break;
        }
        result = resource;
        if (creating)
          await saveProduct(tx, {
            ...c.product.parse(body),
            id: key,
            status: "DRAFT",
          });
        else {
          const current = found(before.fragrances.find((f) => f.id === id));
          const update = c.productPatch.parse(body);
          if (current.status === "ARCHIVED" && update.status === "PUBLISHED") {
            throw new CatalogError(
              "INVALID_STATE",
              "Restore this fragrance to draft first.",
            );
          }
          await saveProduct(tx, { ...current, ...update });
        }
        break;
      }
      case "variants": {
        result = resource;
        found(before.variants.find((v) => v.id === id));
        const { archived, ...fields } = c.variantPatch.parse(body);
        await tx
          .update(t.variants)
          .set({ ...fields, ...archive(archived) })
          .where(eq(t.variants.id, id));
        break;
      }
      case "inventory": {
        if (child === "adjustments") {
          const input = c.adjustment.parse(body);
          const movement = await adjust(tx, id, actor.id, input);
          await appendActivity(tx, {
            actor,
            category: "INVENTORY",
            action: "STOCK_ADJUSTED",
            targetId: id,
            before: { stock: input.expectedOnHand },
            after: { stock: movement.balanceAfter, delta: input.delta },
            reason: input.reason,
            reasonCategory: "ADJUSTMENT",
          });
          return movement;
        }
        const [stock] = await tx
          .update(t.inventory)
          .set(c.threshold.parse(body))
          .where(eq(t.inventory.variantId, id))
          .returning();
        const { sku } = found(before.variants.find((v) => v.id === id));
        await appendActivity(tx, {
          actor,
          category: "INVENTORY",
          action: "THRESHOLD_CHANGED",
          targetId: id,
          before: {
            threshold: found(before.inventory.find((s) => s.variantId === id))
              .lowStockThreshold,
          },
          after: { threshold: stock.lowStockThreshold },
        });
        return { ...stock, sku, low: stock.onHand <= stock.lowStockThreshold };
      }
      default:
        throw new CatalogError("NOT_FOUND", "Unknown resource.", 404);
    }
    const after = await load(tx);
    if (
      after.fragrances.some(
        (p) => p.status === "PUBLISHED" && !validPublication(p, after),
      )
    ) {
      throw new CatalogError(
        "INVALID_STATE",
        "Published fragrances need an active brand, collections, all notes and tags, accords and a live size. Switch to draft first.",
      );
    }
    const record = found(after[result].find((row) => row.id === key));
    function snapshot(catalog: c.ManagedCatalog) {
      const row = catalog[result].find((r) => r.id === key);
      if (!row) return null;
      if ("status" in row) return { status: row.status };
      if ("unitPrice" in row)
        return { price: row.unitPrice, archived: row.archived };
      if ("archived" in row) return { archived: row.archived };
      return null;
    }
    await appendActivity(tx, {
      actor,
      category: "CATALOG",
      action: result.toUpperCase() + (creating ? "_CREATED" : "_EDITED"),
      targetId: key,
      before: snapshot(before),
      after: snapshot(after),
    });
    return record;
  });
}

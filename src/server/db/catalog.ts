import { sql } from "drizzle-orm";
import {
  check, index, integer, pgEnum, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";
import { concentrations, families, images, intensities, moods, occasions, statuses } from "../../contracts/catalog";

const key = () => uuid("id").defaultRandom().primaryKey();
const created = () => timestamp("created_at", { withTimezone: true }).defaultNow().notNull();
const archived = () => timestamp("archived_at", { withTimezone: true });
const named = () => ({ id: key(), name: text("name").notNull(), createdAt: created() });
const editorial = () => ({ ...named(), slug: text("slug").notNull().unique(), story: text("story").notNull() });

export const brandKind = pgEnum("brand_kind", ["HOUSE", "PARTNER"]);
export const family = pgEnum("fragrance_family", families);
export const intensity = pgEnum("fragrance_intensity", intensities);
export const mood = pgEnum("fragrance_mood", moods);
export const occasion = pgEnum("fragrance_occasion", occasions);
export const publication = pgEnum("publication", statuses);
export const concentration = pgEnum("concentration", concentrations);
export const image = pgEnum("bottle_image", images);
export const stage = pgEnum("note_stage", ["TOP", "HEART", "BASE"]);

export const brands = pgTable("brands", {
  ...editorial(), kind: brandKind("kind").default("PARTNER").notNull(), archivedAt: archived(),
}, t => [uniqueIndex("one_house").on(t.kind).where(sql`${t.kind} = 'HOUSE'`)]);
export const collections = pgTable("collections", { ...editorial(), archivedAt: archived() });
export const notes = pgTable("notes", named(), t => [
  uniqueIndex("unique_note_name").on(sql`lower(btrim(${t.name}))`),
]);
export const accords = pgTable("accords", named(), t => [
  uniqueIndex("unique_accord_name").on(sql`lower(btrim(${t.name}))`),
]);
export const fragrances = pgTable("fragrances", {
  ...editorial(),
  brandId: uuid("brand_id").notNull().references(() => brands.id),
  family: family("family").notNull(), intensity: intensity("intensity").notNull(),
  imageKey: image("image_key").notNull(),
  moods: mood("moods").array().notNull(), occasions: occasion("occasions").array().notNull(),
  status: publication("status").notNull().default("DRAFT"),
}, t => [index("catalog_visibility").on(t.status, t.brandId, t.id)]);

const fragranceId = () => uuid("fragrance_id").notNull().references(() => fragrances.id);
export const membership = pgTable("fragrance_collections", {
  fragranceId: fragranceId(), collectionId: uuid("collection_id").notNull().references(() => collections.id),
}, t => [primaryKey({ columns: [t.fragranceId, t.collectionId] }), index("collection_members").on(t.collectionId)]);
export const pyramid = pgTable("fragrance_notes", {
  fragranceId: fragranceId(), noteId: uuid("note_id").notNull().references(() => notes.id),
  stage: stage("stage").notNull(), position: integer("position").notNull(),
}, t => [
  primaryKey({ columns: [t.fragranceId, t.noteId, t.stage] }),
  unique("note_position").on(t.fragranceId, t.stage, t.position), index("note_usage").on(t.noteId),
]);
export const blend = pgTable("fragrance_accords", {
  fragranceId: fragranceId(), accordId: uuid("accord_id").notNull().references(() => accords.id),
  position: integer("position").notNull(),
}, t => [
  primaryKey({ columns: [t.fragranceId, t.accordId] }),
  unique("accord_position").on(t.fragranceId, t.position), index("accord_usage").on(t.accordId),
]);

export const variants = pgTable("variants", {
  id: key(), fragranceId: fragranceId(), sku: text("sku").notNull().unique(),
  concentration: concentration("concentration").notNull(), sizeMl: integer("size_ml").notNull(),
  unitPrice: integer("unit_price").notNull(), archivedAt: archived(), createdAt: created(),
}, t => [
  check("sku_format", sql`${t.sku} ~ '^[A-Z0-9-]{3,48}$'`),
  check("size_bounds", sql`${t.sizeMl} BETWEEN 1 AND 1000`),
  check("price_bounds", sql`${t.unitPrice} BETWEEN 1 AND 100000000`),
  uniqueIndex("live_size").on(t.fragranceId, t.concentration, t.sizeMl).where(sql`${t.archivedAt} IS NULL`),
  index("live_price").on(t.fragranceId, t.unitPrice, t.id).where(sql`${t.archivedAt} IS NULL`),
]);
export const inventory = pgTable("inventory", {
  variantId: uuid("variant_id").primaryKey().references(() => variants.id),
  onHand: integer("on_hand").notNull().default(0),
  lowStockThreshold: integer("low_stock_threshold").notNull().default(5),
}, t => [
  check("stock_nonnegative", sql`${t.onHand} >= 0`),
  check("threshold_bounds", sql`${t.lowStockThreshold} BETWEEN 0 AND 1000000`),
]);

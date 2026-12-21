import { pgTable, text, timestamp, jsonb } from "drizzle-orm/pg-core";
export const demoManifest = pgTable("demo_manifest", {
  namespace: text("namespace").primaryKey(),
  anchor: timestamp("anchor", { withTimezone: true }).notNull(),
  records: jsonb("records").$type<Record<string, string[]>>().notNull(),
});

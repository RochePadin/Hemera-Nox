import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

export async function migrateDatabase(connectionString, test = false) {
  if (!connectionString) throw new Error("Missing migration connection");
  const url = URL.parse(connectionString);
  const expected = test ? "hemera_nox_test" : "hemera_nox";
  if (
    !url ||
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "localhost"].includes(url.hostname) ||
    url.port !== "55432" ||
    url.pathname !== "/" + expected ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      test
        ? "Expected a local hemera_nox_test URL on port 55432 without query parameters."
        : "Expected a local hemera_nox URL without query parameters.",
    );
  }
  const pool = new Pool({ connectionString });
  try {
    const {
      rows: [target],
    } = await pool.query(
      "select current_database() as name, inet_server_port() as port",
    );
    if (target.name !== expected || target.port !== 55432)
      throw new Error("Incorrect migration target.");
    await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
    const catalog = await pool.query(
      "SELECT to_regclass('public.orders') IS NOT NULL AS ready",
    );
    if (!catalog.rows[0].ready) {
      throw new Error(
        "Commerce migration missing. Review the Drizzle migration history before continuing.",
      );
    }
    if (!test) {
      await pool.query(
        `GRANT SELECT, INSERT, UPDATE, DELETE ON session, account, verification TO hn_runtime;
         GRANT SELECT, INSERT, UPDATE (name, updated_at, status, admin_profile) ON "user" TO hn_runtime;
         GRANT SELECT, INSERT, UPDATE ON brands, collections, fragrances, inventory TO hn_runtime;
         GRANT SELECT, INSERT, UPDATE (unit_price, size_ml, concentration, archived_at) ON variants TO hn_runtime;
         GRANT SELECT, INSERT, UPDATE, DELETE ON notes, accords TO hn_runtime;
         GRANT SELECT, INSERT, DELETE ON fragrance_collections, fragrance_notes, fragrance_accords TO hn_runtime;
         GRANT SELECT, INSERT, UPDATE, DELETE ON carts, cart_items TO hn_runtime;
         GRANT SELECT, INSERT, DELETE ON wishlist_items TO hn_runtime;
         GRANT SELECT, INSERT (customer_id, fragrance_id, rating, body, longevity, projection, scent_accuracy, order_item_id), UPDATE (status, moderated_by, moderated_at) ON reviews TO hn_runtime;
         GRANT SELECT, INSERT, UPDATE (status, tracking_ref) ON orders TO hn_runtime;
         GRANT SELECT, INSERT, UPDATE (percent_off, starts_at, ends_at, active) ON coupons TO hn_runtime;
         GRANT SELECT, INSERT, UPDATE (status, refunded_at, collected_at) ON payments TO hn_runtime;
         GRANT SELECT, INSERT ON stock_movements, order_items, order_events, admin_activity, refunds, inspection_lines, return_events TO hn_runtime;
         GRANT SELECT ON demo_manifest TO hn_runtime;
         GRANT INSERT ON activity_reason TO hn_runtime;
         GRANT SELECT, INSERT, DELETE ON logout_intent, helpful_votes TO hn_runtime;
         GRANT SELECT, INSERT, UPDATE (review_id, case_id, position), DELETE ON media TO hn_runtime;
         GRANT SELECT, INSERT, UPDATE (status, revision) ON return_case TO hn_runtime;
         GRANT SELECT, INSERT, UPDATE ("condition", "authorization", "settlement") ON return_units TO hn_runtime;`,
      );
    }
    console.log("Migrated " + expected);
  } finally {
    await pool.end();
  }
}

if (import.meta.main) await migrateDatabase(process.env.MIGRATION_DATABASE_URL);

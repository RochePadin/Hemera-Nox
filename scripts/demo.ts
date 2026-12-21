import { loadEnvFile } from "node:process";
import { drizzle } from "drizzle-orm/node-postgres";
import { pool } from "../src/server/db";
import * as schema from "../src/server/db/schema";
import { demoCredentials } from "./demo-prepare";
import { populateDemo, prepareDemo } from "./demo-data";

async function demo() {
  if (!process.env.SEED_ADMIN_EMAIL) loadEnvFile(".local/seed.env");
  const owner = new URL(process.env.MIGRATION_DATABASE_URL ?? "");
  const runtime = new URL(process.env.DATABASE_URL ?? "");
  if (
    process.env.VITEST ||
    owner.username !== "hn_migration" ||
    runtime.username !== "hn_runtime" ||
    [owner, runtime].some(
      (url) =>
        url.protocol !== "postgresql:" ||
        url.host !== "127.0.0.1:55432" ||
        url.pathname !== "/hemera_nox" ||
        url.search ||
        url.hash,
    )
  )
    throw Error("Expected local development connection pair");
  const config = await demoCredentials(
    ".local/demo.json",
    "presentation",
    new Date(),
  );
  const { rows } = await pool.query(
    "select current_database()='hemera_nox' and current_user='hn_runtime' and inet_server_addr()='127.0.0.1'::inet and inet_server_port()=55432 as ready",
  );
  if (rows[0].ready !== true) throw Error("Incorrect runtime connection");
  const prepared = await prepareDemo(config);
  const migration = drizzle(owner.href, { schema });
  try {
    await migration.transaction((tx) =>
      populateDemo(tx, new Date(config.anchor), prepared),
    );
  } finally {
    await migration.$client.end();
  }
}
demo()
  .then(() =>
    console.log("Demo ready. Sign-in details are in .local/demo.json."),
  )
  .catch(() => {
    console.error(
      "Demo stopped. Check the local connection, seed, migrations, media tools and fixture collisions.",
    );
    process.exitCode = 1;
  })
  .finally(() => pool.end());

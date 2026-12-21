import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const local = globalThis as typeof globalThis & { hemeraPool?: Pool };
export const pool =
  local.hemeraPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    connectionTimeoutMillis: 5000,
  });
if (process.env.NODE_ENV !== "production") local.hemeraPool = pool;
export const db = drizzle(pool, { schema });

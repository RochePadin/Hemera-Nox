import { loadEnvFile } from "node:process";
import { and, eq, isNull } from "drizzle-orm";
import { registration } from "../src/contracts/identity";
import { auth } from "../src/server/auth";
import { db, pool } from "../src/server/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { session, user } from "../src/server/db/schema";
import { assignSeedProfile } from "./seed-admin";
import { seedCatalog } from "./seed-catalog";

async function seed() {
  if (!process.env.SEED_ADMIN_PASSWORD) loadEnvFile(".local/seed.env");
  const url = new URL(process.env.DATABASE_URL ?? "");
  const owner = new URL(process.env.MIGRATION_DATABASE_URL ?? "");
  if (
    !["127.0.0.1", "localhost"].includes(url.hostname) ||
    url.port !== "55432" ||
    url.pathname !== "/hemera_nox" ||
    url.search ||
    url.host !== owner.host ||
    url.pathname !== owner.pathname ||
    owner.search
  ) {
    throw new Error("Seeding requires the local development database.");
  }
  const body = registration.parse({
    name: "House administrator",
    email: process.env.SEED_ADMIN_EMAIL?.toLowerCase(),
    password: process.env.SEED_ADMIN_PASSWORD,
  });
  const existing = await db.query.user.findFirst({
    where: eq(user.email, body.email),
  });
  if (existing) {
    if (existing.role !== "ADMIN")
      throw new Error("Refusing to promote an existing customer.");
    if (existing.status !== "ACTIVE")
      throw new Error("Inactive administrator.");
    if (existing.adminProfile === null)
      await assignSeedProfile(existing.id, body.email, body.password);
    return seedCatalog(existing.id);
  }
  const result = await auth().api.signUpEmail({ body });
  const migration = drizzle(owner.href);
  try {
    await migration.transaction(async (tx) => {
      const updated = await tx
        .update(user)
        .set({ role: "ADMIN", adminProfile: "SUPER" })
        .where(
          and(
            eq(user.id, result.user.id),
            eq(user.email, body.email),
            eq(user.role, "CUSTOMER"),
            eq(user.status, "ACTIVE"),
            isNull(user.adminProfile),
          ),
        )
        .returning({ id: user.id });
      if (updated.length !== 1)
        throw new Error("Failed to create the administrator.");
      await tx.delete(session).where(eq(session.userId, result.user.id));
    });
  } finally {
    await migration.$client.end();
  }
  await seedCatalog(result.user.id);
}

seed()
  .then(() => console.log("Local administrator and catalog are ready."))
  .catch(() => {
    console.error(
      "Seed failed. Check migrations, local credentials and conflicting records.",
    );
    process.exitCode = 1;
  })
  .finally(() => pool.end());

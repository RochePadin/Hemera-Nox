import { eq } from "drizzle-orm";
import { afterAll, expect, it } from "vitest";
import { db, pool } from "../../src/server/db";
import * as t from "../../src/server/db/schema";
import {
  createVariant,
  writeCatalog,
} from "../../src/server/modules/catalog/writes";
import { adjust } from "../../src/server/modules/catalog/inventory";
import {
  editCatalog,
  history,
} from "../../src/server/modules/catalog/repository";
import {
  manageStore,
  readStore,
} from "../../src/server/modules/catalog/service";

afterAll(async () => pool.end());

it("isolates drafts, serializes adjustments and rolls back a failed movement", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (
    url.hostname !== "127.0.0.1" ||
    url.port !== "55432" ||
    url.pathname !== "/hemera_nox_test"
  ) {
    throw new Error(
      "Catalog integration tests require the isolated local test database.",
    );
  }
  const identity = await pool.query(
    "select current_database() as name, inet_server_port() as port",
  );
  expect(identity.rows[0]).toMatchObject({
    name: "hemera_nox_test",
    port: 55432,
  });
  const actorId = crypto.randomUUID();
  const brandId = crypto.randomUUID();
  const productId = crypto.randomUUID();
  const slug = "fixture-" + productId;
  const variantId = await editCatalog(async (tx) => {
    await tx.insert(t.user).values({
      id: actorId,
      name: "Test operator",
      email: actorId + "@example.invalid",
      emailVerified: false,
      role: "ADMIN",
      adminProfile: "SUPER",
      status: "ACTIVE",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await tx
      .insert(t.brands)
      .values({ id: brandId, name: "Fixture", story: "Temporary", slug });
    await tx.insert(t.fragrances).values({
      id: productId,
      slug,
      brandId,
      name: "Hidden",
      story: "Test",
      family: "FRESH",
      imageKey: "marine",
      intensity: "LIGHT",
      moods: [],
      occasions: [],
    });
    return createVariant(tx, productId, {
      sku: productId.toUpperCase(),
      sizeMl: 50,
      concentration: "EDP",
      unitPrice: 10000,
    });
  });
  try {
    const [admin] = await db
      .select()
      .from(t.user)
      .where(eq(t.user.id, actorId));
    expect(() => manageStore(null)).toThrow("Please sign in.");
    expect(() => manageStore({ ...admin, role: "CUSTOMER" })).toThrow(
      "Administrator access required.",
    );
    expect(() => manageStore({ ...admin, status: "SUSPENDED" })).toThrow(
      "Administrator access required.",
    );
    expect(
      (await manageStore(admin)).fragrances.some((f) => f.id === productId),
    ).toBe(true);
    expect((await readStore()).products.some((p) => p.id === productId)).toBe(
      false,
    );
    await expect(
      writeCatalog(admin, "PATCH", "fragrances", productId, undefined, {
        status: "PUBLISHED",
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
    const change = { expectedOnHand: 0, delta: 3, reason: "Test receipt" };
    const submit = () =>
      writeCatalog(
        admin,
        "POST",
        "inventory",
        variantId,
        "adjustments",
        change,
      );
    const attempts = await Promise.allSettled([submit(), submit()]);
    expect(attempts.filter((a) => a.status === "fulfilled")).toHaveLength(1);
    expect(attempts.find((a) => a.status === "rejected")).toMatchObject({
      reason: { code: "STALE_STOCK" },
    });
    await expect(
      editCatalog(async (tx) => {
        await adjust(tx, variantId, actorId, { ...change, expectedOnHand: 3 });
        throw new Error("Test rollback");
      }),
    ).rejects.toThrow("Test rollback");
    expect(await history(variantId, 10, 0)).toMatchObject({
      total: 1,
      data: [{ delta: 3, balanceAfter: 3, actorId, cause: "ADJUSTMENT" }],
    });
    const [balance] = await db
      .select()
      .from(t.inventory)
      .where(eq(t.inventory.variantId, variantId));
    expect(balance.onHand).toBe(3);
  } finally {
    await db.transaction(async (tx) => {
      await tx.delete(t.movements).where(eq(t.movements.variantId, variantId));
      await tx.delete(t.inventory).where(eq(t.inventory.variantId, variantId));
      await tx.delete(t.variants).where(eq(t.variants.id, variantId));
      await tx.delete(t.fragrances).where(eq(t.fragrances.id, productId));
      await tx.delete(t.brands).where(eq(t.brands.id, brandId));
      await tx
        .delete(t.adminActivity)
        .where(eq(t.adminActivity.actorId, actorId));
      await tx.delete(t.user).where(eq(t.user.id, actorId));
    });
  }
});

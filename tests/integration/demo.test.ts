import { afterAll, expect, it, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { auth } from "../../src/server/auth";
import { db, pool } from "../../src/server/db";
import * as t from "../../src/server/db/schema";
import * as stock from "../../src/server/modules/catalog/inventory";
import { commerceFixture } from "../commerce-fixture";
import { insertSeedCatalog } from "../../scripts/seed-catalog";
import { prepareDemo, populateDemo } from "../../scripts/demo-data";
import { demoCredentials, prepareMedia } from "../../scripts/demo-prepare";

afterAll(() => pool.end());

it("resumes demo setup without duplicate sales", async () => {
  const f = await commerceFixture();
  const namespace = "test-" + crypto.randomUUID();
  const file = join(".local/tmp", namespace + ".json");
  const baseline = await f.user("ADMIN");
  const rollback = new Error("Remove the entire isolated demo");
  const anchor = new Date("2026-12-11T16:00:00.000Z");
  const owned: string[] = [];
  try {
    const config = await demoCredentials(file, namespace, anchor);
    owned.push(...config.media);
    const staged = await prepareMedia(config);
    await rm(join(".local/tmp/media-test", config.media[2]));
    const prepared = await prepareDemo(config);
    expect(prepared.media).toEqual(staged);
    expect((await demoCredentials(file, namespace, new Date())).anchor).toBe(
      config.anchor,
    );
    await expect(
      db.transaction(async (tx) => {
        await insertSeedCatalog(tx, baseline.id);
        const original = await tx
          .select()
          .from(t.inventory)
          .innerJoin(t.variants, eq(t.variants.id, t.inventory.variantId))
          .where(inArray(t.variants.sku, ["FIRST-LIGHT-50", "SALT-GARDEN-50"]));
        expect(original).toHaveLength(2);
        for (const { inventory } of original)
          if (inventory.onHand > 0)
            await stock.adjust(tx, inventory.variantId, baseline.id, {
              expectedOnHand: inventory.onHand,
              delta: -inventory.onHand,
              reason: "Sold out before import",
            });
        const run = () =>
          tx.transaction((inner) => populateDemo(inner, anchor, prepared));
        const balances = () =>
          tx.select().from(t.inventory).orderBy(t.inventory.variantId);
        const before = await balances();
        await expect(
          tx.transaction(async (inner) => {
            await inner.insert(t.user).values({
              id: crypto.randomUUID(),
              name: "Collision",
              email: prepared.users[0].email,
            });
            await populateDemo(inner, anchor, prepared);
          }),
        ).rejects.toThrow(/collision/i);
        const movement = stock.moveStock;
        const fail = vi
          .spyOn(stock, "moveStock")
          .mockImplementationOnce(async (...args) => {
            await movement(...args);
            throw new Error("Interrupted sale");
          });
        try {
          await expect(run()).rejects.toThrow("Interrupted sale");
        } finally {
          fail.mockRestore();
        }
        expect(await balances()).toEqual(before);
        const expected = {
          active: 30,
          suspended: 5,
          admins: 2,
          scents: 6,
          orders: 100,
          approved: 75,
          pending: 10,
          rejected: 5,
          enabled: 5,
          paused: 3,
        };
        expect(await run()).toMatchObject(expected);
        const [manifest] = await tx
          .select()
          .from(t.demoManifest)
          .where(eq(t.demoManifest.namespace, namespace));
        const { users, variants, orders } = manifest.records;
        const [account] = await tx
          .select()
          .from(t.account)
          .where(eq(t.account.userId, users[0]));
        if (!account.password) throw Error("Missing credential");
        expect(
          await (
            await auth().$context
          ).password.verify({
            password: config.accounts[0].password,
            hash: account.password,
          }),
        ).toBe(true);
        expect(await tx.$count(t.orders, inArray(t.orders.id, orders))).toBe(
          100,
        );
        expect(
          await tx.$count(
            t.movements,
            and(
              inArray(t.movements.actorId, users),
              eq(t.movements.cause, "SALE"),
            ),
          ),
        ).toBe(120);
        const attempts = await tx
          .select()
          .from(t.orders)
          .where(inArray(t.orders.id, orders));
        const distribution = Object.groupBy(attempts, (row) => row.status);
        expect(
          Object.fromEntries(
            Object.entries(distribution).map(([key, rows]) => [
              key,
              rows.length,
            ]),
          ),
        ).toEqual({
          DELIVERED: 65,
          CONFIRMED: 8,
          PROCESSING: 6,
          SHIPPED: 5,
          CANCELLED: 5,
          PAYMENT_FAILED: 5,
          DELIVERY_FAILED: 3,
          RETURNED: 3,
        });
        expect(
          new Set(
            attempts.map((row) =>
              new Date(row.createdAt.getTime() + 8 * 3600000)
                .toISOString()
                .slice(0, 10),
            ),
          ).size,
        ).toBe(30);
        const timeline = await tx
          .select()
          .from(t.orderEvents)
          .where(inArray(t.orderEvents.orderId, orders));
        expect(timeline.every((event) => event.createdAt <= anchor)).toBe(true);
        const deliveries = timeline.filter(
          (event) => event.status === "DELIVERED",
        );
        expect(deliveries).toHaveLength(65);
        const submissions = await tx
          .select({
            id: t.reviews.id,
            createdAt: t.reviews.createdAt,
            moderatedAt: t.reviews.moderatedAt,
            orderId: t.orderItems.orderId,
          })
          .from(t.reviews)
          .innerJoin(t.orderItems, eq(t.orderItems.id, t.reviews.orderItemId))
          .where(inArray(t.reviews.id, manifest.records.reviews));
        expect(submissions).toHaveLength(90);
        expect(
          submissions.every(
            (review) =>
              deliveries.some(
                (event) =>
                  event.orderId === review.orderId &&
                  event.createdAt < review.createdAt,
              ) &&
              review.createdAt <= anchor &&
              (!review.moderatedAt ||
                (review.moderatedAt > review.createdAt &&
                  review.moderatedAt <= anchor)),
          ),
        ).toBe(true);
        const starId = manifest.records.reviews[26];
        expect(
          await tx.query.reviews.findFirst({ where: eq(t.reviews.id, starId) }),
        ).toMatchObject({
          status: "APPROVED",
          body: null,
          longevity: null,
          projection: null,
          scentAccuracy: null,
        });
        expect(await tx.$count(t.media, eq(t.media.reviewId, starId))).toBe(0);
        const events = await tx
          .select()
          .from(t.adminActivity)
          .where(inArray(t.adminActivity.actorId, users));
        expect(
          events.every(
            (event) => event.source === "DEMO" && event.occurredAt <= anchor,
          ),
        ).toBe(true);
        const first = await balances();
        expect(first.filter((r) => !variants.includes(r.variantId))).toEqual(
          before,
        );
        expect(
          first
            .filter((r) => variants.includes(r.variantId))
            .every((r) => r.onHand === 12),
        ).toBe(true);
        await stock.adjust(tx, variants[0], baseline.id, {
          expectedOnHand: 12,
          delta: 2,
          reason: "Manual edit",
        });
        const manual = await balances();
        const total = await tx.$count(t.movements);
        expect(await run()).toMatchObject(expected);
        expect(await balances()).toEqual(manual);
        expect(await tx.$count(t.movements)).toBe(total);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  } finally {
    for (const id of owned)
      for (const suffix of ["", ".demo"])
        await rm(join(".local/tmp/media-test", id + suffix), { force: true });
    await rm(file, { force: true });
    await f.cleanup();
  }
}, 120000);

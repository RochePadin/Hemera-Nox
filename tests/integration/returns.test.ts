import { afterAll, expect, it, onTestFinished } from "vitest";
import { and, eq } from "drizzle-orm";
import { db, pool } from "../../src/server/db";
import * as t from "../../src/server/db/schema";
import type { Actor } from "../../src/server/auth/policy";
import {
  openReturn,
  readReturns,
  actOnReturn,
  submitReturn,
} from "../../src/server/modules/commerce/returns";
import { address, commerceFixture } from "../commerce-fixture";
import { saveCoupon } from "../../src/server/modules/commerce/coupons";
import {
  cartRequest,
  quoteCart,
} from "../../src/server/modules/commerce/shopping";
import {
  placeOrder,
  readOrder,
  transitionOrder,
} from "../../src/server/modules/commerce/orders";
import { dashboard } from "../../src/server/modules/commerce/admin";
import {
  submitReview,
  moderateReview,
} from "../../src/server/modules/commerce/reviews";
import { exportActivity } from "../../src/server/modules/commerce/activity";
import { publishedRatings } from "../../src/server/modules/commerce/review-repository";
import type { ReturnView } from "../../src/contracts/returns";

afterAll(() => pool.end());
async function setup(percentOff = 10, solar = false) {
  const f = await commerceFixture();
  onTestFinished(f.cleanup);
  const admin = await f.user("ADMIN"),
    buyer = await f.user();
  const [operations] = await db
    .update(t.user)
    .set({ adminProfile: "OPERATIONS" })
    .where(eq(t.user.id, (await f.user("ADMIN")).id))
    .returning();
  const baseline = await dashboard(admin);
  const { variantId } = await f.catalog(admin, {
    price: 160000,
    ...(solar ? { name: "Solar Veil", imageKey: "solar" as const } : {}),
  });
  await saveCoupon(admin, {
    code: f.code,
    active: true,
    percentOff,
    startsAt: new Date(Date.now() - 60000).toISOString(),
    endsAt: new Date(Date.now() + 600000).toISOString(),
  });
  await cartRequest(buyer, undefined, "PUT", variantId, 2);
  const expected = await quoteCart(buyer, { couponCode: f.code });
  const key = crypto.randomUUID();
  const attempt = () =>
    placeOrder(buyer, key, {
      address,
      simulation: "APPROVE",
      expected,
      method: "COD",
    });
  const { order } = await attempt();
  expect((await attempt()).order.id).toBe(order.id);
  expect((await dashboard(admin)).paidRevenue).toBe(baseline.paidRevenue);
  await transitionOrder(operations, order.id, {
    expectedStatus: "CONFIRMED",
    status: "PROCESSING",
  });
  await transitionOrder(operations, order.id, {
    expectedStatus: "PROCESSING",
    status: "SHIPPED",
    trackingRef: "TEST-123",
  });
  const receipt = await transitionOrder(operations, order.id, {
    expectedStatus: "SHIPPED",
    status: "DELIVERED",
  });
  const input = (quantity: number) => ({
    lines: [{ variantId, quantity }],
    reason: "Damaged cap",
    explanation: "Cap is broken.",
  });
  const open = (quantity = 1) =>
    openReturn(buyer, order.id, crypto.randomUUID(), input(quantity));
  async function receive(item: ReturnView) {
    const approved =
      item.status === "APPROVED"
        ? item
        : await act(operations, item, "APPROVE");
    const shipped = await act(buyer, approved, "SHIP", {
      trackingRef: "RT-12",
    });
    return act(operations, shipped, "RECEIVE");
  }
  const inspect = (
    item: ReturnView,
    resellable: number,
    damaged: number,
    missing = 0,
  ) =>
    act(operations, item, "INSPECT", {
      lines: [{ variantId, resellable, damaged, missing }],
      ...(missing ? { reason: "Short by one" } : {}),
    });
  const movements = () =>
    db.select().from(t.movements).where(eq(t.movements.variantId, variantId));
  return {
    f,
    baseline,
    admin,
    operations,
    buyer,
    receipt,
    input,
    open,
    receive,
    inspect,
    movements,
  };
}
function act(
  actor: Actor,
  item: ReturnView,
  action: string,
  extra: object = {},
) {
  return actOnReturn(actor, item.id, {
    action,
    expectedRevision: item.revision,
    ...extra,
  });
}
const reason = { reason: "Reviewed warehouse report" };
it("reserves one remaining unit at the delivery cutoff", async () => {
  const { open, f, buyer, receipt, input } = await setup();
  await open();
  const keys = [crypto.randomUUID(), crypto.randomUUID()];
  const results = await Promise.allSettled(
    keys.map((k) => submitReturn(buyer, receipt.id, k, input(1))),
  );
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const key = keys[results.findIndex((r) => r.status === "fulfilled")];
  expect((await submitReturn(buyer, receipt.id, key, input(1))).created).toBe(
    false,
  );
  await expect(
    submitReturn(buyer, receipt.id, key, input(2)),
  ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
  await expect(readReturns(await f.user(), receipt.id)).rejects.toMatchObject({
    status: 404,
  });
  await db
    .update(t.orderEvents)
    .set({ createdAt: new Date(Date.now() - 604800000) })
    .where(
      and(
        eq(t.orderEvents.orderId, receipt.id),
        eq(t.orderEvents.status, "DELIVERED"),
      ),
    );
  await expect(open()).rejects.toThrow("seven days");
  expect((await submitReturn(buyer, receipt.id, key, input(1))).created).toBe(
    false,
  );
});
it("prevents self review after a role change and permits separate shortfall appeal", async () => {
  const {
    open,
    buyer,
    operations,
    admin,
    receive,
    inspect,
    receipt,
    movements,
  } = await setup();
  const request = await open(2);
  await expect(act(admin, request, "APPROVE")).rejects.toMatchObject({
    status: 403,
  });
  const denied = await act(operations, request, "REJECT", reason);
  const appeal = await act(buyer, denied, "APPEAL", reason);
  const [promoted] = await db
    .update(t.user)
    .set({ adminProfile: "SUPER" })
    .where(eq(t.user.id, operations.id))
    .returning();
  await expect(act(promoted, appeal, "OVERTURN", reason)).rejects.toMatchObject(
    { status: 403 },
  );
  await db
    .update(t.user)
    .set({ adminProfile: "OPERATIONS" })
    .where(eq(t.user.id, operations.id));
  const received = await receive(await act(admin, appeal, "OVERTURN", reason));
  const inspected = await inspect(received, 0, 1, 1);
  const disputed = await act(buyer, inspected, "APPEAL", reason);
  const partial = await act(operations, disputed, "REFUND", reason);
  expect(partial.status).toBe("APPEALED");
  expect(partial.events.at(-1)?.amount).toBe(144000);
  const resolved = await act(admin, partial, "OVERTURN", reason);
  const final = await act(operations, resolved, "REFUND", reason);
  expect(final.status).toBe("CLOSED");
  expect(final.events.at(-1)?.amount).toBe(159000);
  expect((await readOrder(buyer, receipt.id)).payment.status).toBe("REFUNDED");
  expect((await movements()).filter((m) => m.cause === "RETURN")).toHaveLength(
    0,
  );
});
it.each([10, 100])(
  "refunds damaged and resellable quantities only once with %i percent off",
  async (percent) => {
    const { open, operations, receive, inspect, buyer, receipt, movements } =
      await setup(percent);
    for (let i = 0; i < 2; i++) {
      const received = await receive(await open());
      await expect(inspect(received, 1, 1)).rejects.toMatchObject({
        status: 409,
      });
      const checks = await Promise.allSettled([
        inspect(received, 1, 0),
        inspect(received, 1, 0),
      ]);
      const successes = checks.filter((c) => c.status === "fulfilled");
      expect(successes).toHaveLength(1);
      const settle = () =>
        act(operations, successes[0].value, "REFUND", reason);
      const results = await Promise.allSettled([settle(), settle()]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const updated = await readOrder(buyer, receipt.id);
      expect(updated.refunds.map((r) => r.amount)).toEqual(
        (percent === 100 ? [0, 15000] : [144000, 159000])
          .slice(0, i + 1)
          .filter(Boolean),
      );
      expect(updated.payment.status).toBe(
        i ? "REFUNDED" : percent === 100 ? "PAID" : "PARTIALLY_REFUNDED",
      );
    }
    expect(
      (await movements()).filter((m) => m.cause === "RETURN"),
    ).toHaveLength(2);
  },
);
it("reconciles a new fragrance from purchase to refund", async () => {
  const {
    f,
    open,
    operations,
    admin,
    receive,
    inspect,
    buyer,
    receipt,
    movements,
    baseline,
  } = await setup(10, true);
  expect(receipt.items[0].fragranceName).toBe("Solar Veil");
  const review = await submitReview(buyer, f.fragranceId, { rating: 5 });
  await moderateReview(operations, review.id, { status: "APPROVED" });
  const item = await inspect(await receive(await open()), 0, 1);
  await act(operations, item, "REFUND", reason);
  const order = await readOrder(buyer, receipt.id);
  expect(order.total).toBe(303000);
  expect(order.refunds.map((r) => r.amount)).toEqual([144000]);
  const totals = await dashboard(admin);
  expect(totals.orderCount - baseline.orderCount).toBe(1);
  expect(totals.paidRevenue - baseline.paidRevenue).toBe(159000);
  expect(
    (await movements())
      .filter((m) => m.cause !== "ADJUSTMENT")
      .map((m) => m.delta),
  ).toEqual([-2]);
  const csv = await exportActivity(admin, { q: item.id, category: "REFUND" });
  expect(csv.match(/RETURN_REFUND/g)).toHaveLength(1);
  expect(csv).toContain("CLOSED");
  expect(csv).not.toContain(reason.reason);
  const ratings = await db.transaction((tx) => publishedRatings(tx));
  expect(
    ratings.find((r) => r.fragranceId === f.fragranceId)?.ratingCount,
  ).toBe(1);
});

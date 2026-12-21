import { it, expect, afterAll, onTestFinished, vi } from "vitest";
import * as inventory from "../../src/server/modules/catalog/inventory";
import { writeCatalog } from "../../src/server/modules/catalog/writes";
import * as repository from "../../src/server/modules/commerce/order-repository";
import { eq, inArray } from "drizzle-orm";
import { db, pool } from "../../src/server/db";
import * as t from "../../src/server/db/schema";
import {
  cartRequest,
  comparisonCatalog,
  mergeCart,
  quoteCart,
  saveFragrance,
  wishlist,
} from "../../src/server/modules/commerce/shopping";
import {
  listOrders,
  placeOrder,
  readOrder,
  transitionOrder,
} from "../../src/server/modules/commerce/orders";
import {
  dashboard,
  setCustomerStatus,
} from "../../src/server/modules/commerce/admin";
import type { Place } from "../../src/contracts/commerce";
import { coupon } from "../../src/contracts/coupons";
import { storeRequest } from "../../src/server/modules/commerce/service";
import { movementPage } from "../../src/server/modules/catalog/service";
import { hash } from "../../src/server/modules/commerce/model";
import { reviewHistory } from "../../src/server/modules/commerce/reviews";
import {
  address,
  commerceFixture,
  deliver,
  emptySalesPeriod,
  ship,
} from "../commerce-fixture";

afterAll(async () => pool.end());

async function setup() {
  const fixture = await commerceFixture();
  onTestFinished(fixture.cleanup);
  const admin = await fixture.user("ADMIN");
  return { fixture, admin };
}

it("replays COD before reading the empty cart", async () => {
  const { fixture, admin } = await setup();
  const buyer = await fixture.user();
  const { variantId } = await fixture.catalog(admin, { stock: 1 });
  await cartRequest(buyer, undefined, "PUT", variantId, 1);
  const key = crypto.randomUUID();
  const body = {
    address,
    expected: await quoteCart(buyer),
    simulation: "APPROVE",
    method: "COD",
  };
  const first = await placeOrder(buyer, key, body);
  const replay = await placeOrder(buyer, key, body);
  expect(replay).toEqual({ order: first.order, created: false });
  expect(replay.order.payment).toMatchObject({
    method: "COD",
    status: "UNPAID",
    collectedAt: null,
  });
  const movements = await movementPage(admin, variantId, {});
  expect(movements.data.filter((m) => m.cause === "SALE")).toHaveLength(1);
  await expect(
    placeOrder(buyer, key, { ...body, method: "MAYA" }),
  ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
});

it("replays a coherent receipt during a concurrent cancellation", async () => {
  const { fixture, admin } = await setup();
  const buyer = await fixture.user();
  const { variantId } = await fixture.catalog(admin);
  await cartRequest(buyer, undefined, "PUT", variantId, 1);
  const key = crypto.randomUUID();
  const body = {
    address,
    expected: await quoteCart(buyer),
    simulation: "APPROVE",
    method: "MAYA",
  };
  const { order } = await placeOrder(buyer, key, body);
  const [cancelled, replay] = await Promise.all([
    transitionOrder(admin, order.id, {
      expectedStatus: "CONFIRMED",
      status: "CANCELLED",
      reason: "Buyer requested cancellation",
    }),
    placeOrder(buyer, key, body),
  ]);
  expect(replay.created).toBe(false);
  expect([order, await readOrder(buyer, cancelled.id)]).toContainEqual(
    replay.order,
  );
  expect(cancelled.refunds.map((r) => r.amount)).toEqual([order.total]);
});

it("settles delivery once and reconciles failed deliveries", async () => {
  const { fixture, admin } = await setup();
  const buyer = await fixture.user();
  const { variantId } = await fixture.catalog(admin, {
    price: 144000,
    stock: 8,
  });
  const { from, to } = await emptySalesPeriod();
  const report = () =>
    repository.orderMetrics(db, {
      from: from.toISOString(),
      to: to.toISOString(),
    });
  async function purchase(method = "COD") {
    await cartRequest(buyer, undefined, "PUT", variantId, 2);
    const { order } = await placeOrder(buyer, crypto.randomUUID(), {
      address,
      expected: await quoteCart(buyer),
      simulation: "APPROVE",
      method,
    });
    await db
      .update(t.orders)
      .set({ createdAt: from })
      .where(eq(t.orders.id, order.id));
    return order;
  }
  async function dispatch(method = "COD") {
    const { id } = await purchase(method);
    await transitionOrder(admin, id, {
      expectedStatus: "CONFIRMED",
      status: "PROCESSING",
    });
    return transitionOrder(admin, id, {
      expectedStatus: "PROCESSING",
      status: "SHIPPED",
      trackingRef: "HN-77",
    });
  }
  const cod = await dispatch();
  expect(await report()).toMatchObject({
    paidRevenue: 0,
    paidCount: 0,
    orderCount: 1,
  });
  const deliverOnce = (actor: typeof admin) =>
    transitionOrder(actor, cod.id, {
      expectedStatus: "SHIPPED",
      status: "DELIVERED",
    });
  const other = await fixture.user("ADMIN");
  const race = await Promise.allSettled([
    deliverOnce(admin),
    deliverOnce(other),
  ]);
  expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect((await readOrder(buyer, cod.id)).payment).toMatchObject({
    status: "PAID",
    collectedAt: expect.any(String),
  });
  expect(await report()).toMatchObject({
    paidRevenue: 303000,
    paidCount: 1,
    orderCount: 1,
  });
  const cancel = await purchase();
  expect(
    await transitionOrder(admin, cancel.id, {
      expectedStatus: "CONFIRMED",
      status: "CANCELLED",
    }),
  ).toMatchObject({ payment: { status: "VOIDED" }, refunds: [] });
  for (const method of ["COD", "GCASH"]) {
    const shipped = await dispatch(method);
    const failed = await transitionOrder(admin, shipped.id, {
      expectedStatus: "SHIPPED",
      status: "DELIVERY_FAILED",
      reason: "Refused at door",
    });
    expect(failed).toMatchObject({
      trackingRef: "HN-77",
      payment: { status: method === "COD" ? "VOIDED" : "PAID" },
      refunds: [],
    });
    const inspect = (damaged: number) =>
      transitionOrder(admin, shipped.id, {
        expectedStatus: "DELIVERY_FAILED",
        status: "RETURNED",
        reason: "Refused parcel received",
        inspections: [
          { orderItemId: shipped.items[0].id, resellable: 1, damaged },
        ],
      });
    await expect(inspect(2)).rejects.toMatchObject({ code: "INVALID_STATE" });
    const returned = await inspect(1);
    expect(returned.trackingRef).toBe("HN-77");
    expect(returned.refunds.map((r) => r.amount)).toEqual(
      method === "COD" ? [] : [303000],
    );
    await expect(inspect(1)).rejects.toMatchObject({ code: "INVALID_STATE" });
    const ledger = await movementPage(admin, variantId, {});
    expect(
      ledger.data.filter(
        (m) => m.orderItemId === shipped.items[0].id && m.cause === "RETURN",
      ),
    ).toMatchObject([{ delta: 1, inspectionLineId: expect.any(String) }]);
  }
  expect(await report()).toMatchObject({
    paidRevenue: 303000,
    paidCount: 1,
    orderCount: 4,
  });
});

it("cleans up a lost first guest response and an emptied retry cart, leaving another guest's bottle alone", async () => {
  const { fixture, admin } = await setup();
  await fixture.catalog(admin);
  const other = await cartRequest(null, undefined, "PUT", fixture.variantId, 1);
  fixture.trackGuest(other.issued);
  const interrupted = await commerceFixture();
  const digests: string[] = [];
  async function firstAdd() {
    const { issued } = await cartRequest(
      null,
      undefined,
      "PUT",
      fixture.variantId,
      1,
    );
    if (!issued) throw new Error("Expected a new guest cart");
    interrupted.trackGuest(issued);
    digests.push(hash(issued));
    return issued;
  }
  const count = () => db.$count(t.carts, inArray(t.carts.guestDigest, digests));
  try {
    // The server committed the first add, but its cookie never reached the shopper.
    await firstAdd();
    const retry = await firstAdd();
    await cartRequest(null, retry, "DELETE", fixture.variantId);
    expect(await count()).toBe(2);
  } finally {
    await interrupted.cleanup();
  }
  expect(await count()).toBe(0);
  expect((await cartRequest(null, other.issued)).data.lines).toHaveLength(1);
});

it.each(["save", "payment"])(
  "cleans a shared catalog after %s without touching another cart",
  async (stop) => {
    const { fixture: other, admin: operator } = await setup();
    await other.catalog(operator);
    const customer = await other.user();
    await cartRequest(customer, undefined, "PUT", other.variantId, 1);

    const { fixture, admin } = await setup();
    const buyer = await fixture.user();
    const pearl = await fixture.catalog(admin);
    const iris = await fixture.catalog(admin);
    await writeCatalog(
      admin,
      "PATCH",
      "fragrances",
      iris.fragranceId,
      undefined,
      {
        name: "Iris Mist",
        notes: pearl.notes,
      },
    );
    await saveFragrance(buyer, iris.fragranceId, true);
    if (stop === "payment") {
      await cartRequest(buyer, undefined, "PUT", iris.variantId, 1);
      const id = await fixture.purchase(buyer);
      expect((await readOrder(buyer, id)).items).toHaveLength(2);
    }
    await fixture.cleanup();
    expect(
      await db.$count(t.user, inArray(t.user.id, [buyer.id, admin.id])),
    ).toBe(0);
    const ids = [pearl, iris].flatMap((item) => [
      item.fragranceId,
      item.brandId,
      item.collectionId,
      item.accordId,
      item.variantId,
      item.secondVariantId,
      ...Object.values(item.notes).flat(),
    ]);
    for (const table of [
      t.fragrances,
      t.variants,
      t.notes,
      t.accords,
      t.brands,
      t.collections,
    ]) {
      expect(await db.$count(table, inArray(table.id, ids))).toBe(0);
    }
    expect((await cartRequest(customer)).data.lines).toHaveLength(1);
  },
);

it("merges once, serializes the last bottle and reverses only once", async () => {
  const { fixture, admin } = await setup();
  const { variantId: id, secondVariantId, fragranceId, code } = fixture;
  const a = await fixture.user();
  const b = await fixture.user();
  await fixture.catalog(admin, { stock: 10, secondStock: 10 });
  await expect(cartRequest(admin)).rejects.toMatchObject({ status: 403 });
  await expect(quoteCart(null)).rejects.toMatchObject({ status: 401 });
  await expect(saveFragrance(null, fragranceId, true)).rejects.toMatchObject({
    status: 401,
  });
  await Promise.all([
    saveFragrance(a, fragranceId, true),
    saveFragrance(a, fragranceId, true),
  ]);
  expect((await wishlist(a)).data).toHaveLength(1);
  expect((await wishlist(b)).data).toHaveLength(0);
  const guest = await cartRequest(null, undefined, "PUT", id, 6);
  fixture.trackGuest(guest.issued);
  expect(guest.issued).toMatch(/^[a-f0-9]{64}$/);
  await cartRequest(a, undefined, "PUT", id, 7);
  const merged = await Promise.all([
    mergeCart(a, guest.issued),
    mergeCart(a, guest.issued),
  ]);
  expect(merged.flatMap((m) => m.reducedVariantIds)).toEqual([id]);
  expect((await cartRequest(null, guest.issued)).data.lines).toHaveLength(0);
  expect((await cartRequest(a)).data.lines[0].quantity).toBe(10);
  const old = await quoteCart(a);
  await db.transaction((tx) =>
    inventory.adjust(tx, id, admin.id, {
      delta: -9,
      expectedOnHand: 10,
      reason: "Stock count",
    }),
  );
  expect((await cartRequest(a)).data.lines[0].state).toBe("INSUFFICIENT");
  await expect(quoteCart(a)).rejects.toMatchObject({ code: "OUT_OF_STOCK" });
  for (const owner of [a, b]) await cartRequest(owner, undefined, "PUT", id, 1);
  const path = ["admin", "coupons"];
  const offer = {
    code,
    active: true,
    percentOff: 25,
    startsAt: new Date(Date.now() - 86400000).toISOString(),
    endsAt: new Date(Date.now() + 86400000).toISOString(),
  };
  await expect(
    storeRequest(null, "GET", path, {}, undefined),
  ).rejects.toMatchObject({ status: 401 });
  await expect(storeRequest(a, "POST", path, {}, offer)).rejects.toMatchObject({
    status: 403,
  });
  const create = () => storeRequest(admin, "POST", path, {}, offer);
  const saved = coupon.parse((await create()).data);
  await expect(create()).rejects.toMatchObject({
    code: "DUPLICATE",
    status: 409,
  });
  const edit = (fields: unknown) =>
    storeRequest(admin, "PATCH", [...path, saved.id], {}, fields);
  await expect(edit({ endsAt: offer.startsAt })).rejects.toMatchObject({
    name: "ZodError",
  });
  const apply = { couponCode: code };
  const current = await quoteCart(a, apply);
  expect(current).toMatchObject({
    couponCode: code,
    discount: 75000,
    total: 240000,
  });
  const stale = { address, expected: current, simulation: "APPROVE" };
  await edit({ active: false });
  expect(
    (await storeRequest(admin, "GET", path, { active: "false" }, undefined))
      .data,
  ).toContainEqual({ ...saved, active: false });
  await expect(quoteCart(a, apply)).rejects.toMatchObject({
    code: "INVALID_COUPON",
  });
  await expect(placeOrder(a, crypto.randomUUID(), stale)).rejects.toMatchObject(
    { code: "INVALID_COUPON" },
  );
  const enabled = async () =>
    (await storeRequest(admin, "GET", path, { active: "true" }, undefined))
      .data;
  const scheduled = await edit({
    active: true,
    startsAt: new Date(Date.now() + 3600000).toISOString(),
  });
  expect(await enabled()).toContainEqual(scheduled.data);
  await expect(quoteCart(a, apply)).rejects.toMatchObject({
    code: "INVALID_COUPON",
  });
  const expired = await edit({
    active: true,
    startsAt: offer.startsAt,
    endsAt: new Date(Date.now() - 3600000).toISOString(),
  });
  expect(await enabled()).toContainEqual(expired.data);
  await expect(placeOrder(a, crypto.randomUUID(), stale)).rejects.toMatchObject(
    { code: "INVALID_COUPON" },
  );
  await edit({ endsAt: offer.endsAt, percentOff: 10 });
  await expect(placeOrder(a, crypto.randomUUID(), stale)).rejects.toMatchObject(
    { code: "QUOTE_CHANGED" },
  );
  const quoted = await quoteCart(a, apply);
  await expect(
    placeOrder(a, crypto.randomUUID(), {
      ...stale,
      expected: { ...quoted, discount: 300000, total: 15000 },
    }),
  ).rejects.toMatchObject({ code: "QUOTE_CHANGED" });
  expect(await db.$count(t.orders, eq(t.orders.couponId, saved.id))).toBe(0);
  const body: Place = {
    address,
    expected: quoted,
    simulation: "APPROVE",
  };
  await expect(
    placeOrder(a, crypto.randomUUID(), { ...body, expected: old }),
  ).rejects.toMatchObject({ code: "QUOTE_CHANGED" });
  const baseline = await dashboard(admin);
  await db
    .update(t.variants)
    .set({ unitPrice: 310000 })
    .where(eq(t.variants.id, id));
  await expect(placeOrder(a, crypto.randomUUID(), body)).rejects.toMatchObject({
    code: "QUOTE_CHANGED",
  });
  await db
    .update(t.variants)
    .set({ unitPrice: 300000 })
    .where(eq(t.variants.id, id));
  const insert = repository.insertOrder;
  const duringCheckout = vi
    .spyOn(repository, "insertOrder")
    .mockImplementationOnce(async (...args) => {
      // An independent operator cannot edit eligibility between validation and insert.
      await expect(
        pool.query("SELECT id FROM coupons WHERE id=$1 FOR UPDATE NOWAIT", [
          saved.id,
        ]),
      ).rejects.toMatchObject({ code: "55P03" });
      return insert(...args);
    });
  const failed = await placeOrder(a, crypto.randomUUID(), {
    ...body,
    simulation: "DECLINE",
  }).finally(() => duringCheckout.mockRestore());
  expect(failed.order).toMatchObject({
    status: "PAYMENT_FAILED",
    couponCode: code,
    discount: 30000,
    payment: { status: "FAILED", amount: 285000 },
  });
  expect(await quoteCart(a, apply)).toEqual(body.expected);
  const keys = [crypto.randomUUID(), crypto.randomUUID()];
  const race = await Promise.allSettled([
    placeOrder(a, keys[0], body),
    placeOrder(b, keys[1], body),
  ]);
  expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(race.find((r) => r.status === "rejected")).toMatchObject({
    reason: { code: "OUT_OF_STOCK" },
  });
  const win = race[0].status === "fulfilled" ? 0 : 1;
  const winner = [a, b][win],
    other = [b, a][win];
  await edit({ active: false, percentOff: 100 });
  const replay = await placeOrder(winner, keys[win], body);
  expect(replay.created).toBe(false);
  expect(replay.order).toMatchObject({
    couponCode: code,
    discount: 30000,
    total: 285000,
  });
  expect(replay.order).not.toHaveProperty("couponId");
  await expect(
    placeOrder(winner, keys[win], {
      ...body,
      expected: { ...quoted, couponCode: null },
    }),
  ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
  const orderId = replay.order.id;
  expect(replay.order).not.toHaveProperty("customerId");
  expect(failed.order).not.toHaveProperty("customerId");
  const filter = { status: "PAID", pageSize: "1" };
  const mine = await listOrders(winner, filter);
  expect(mine.meta.total).toBe(1);
  expect(mine.data[0]).not.toHaveProperty("customerId");
  expect((await listOrders(other, filter)).meta.total).toBe(0);
  expect((await listOrders({ ...winner, id: "" }, filter)).meta.total).toBe(0);
  await expect(listOrders(winner, {}, true)).rejects.toMatchObject({
    status: 403,
  });
  await expect(readOrder(admin, orderId)).rejects.toMatchObject({
    status: 403,
  });
  const managed = await listOrders(
    admin,
    { ...filter, customerId: winner.id },
    true,
  );
  expect(managed).toMatchObject({
    meta: { total: 1 },
    data: [{ id: orderId, customerId: winner.id }],
  });
  expect(await readOrder(admin, orderId, true)).toMatchObject({
    customerId: winner.id,
  });
  expect(await dashboard(admin)).toMatchObject({
    paidRevenue: baseline.paidRevenue + body.expected.total,
    paidCount: baseline.paidCount + 1,
    orderCount: baseline.orderCount + 2,
  });
  expect((await cartRequest(winner)).data.lines).toEqual([]);
  expect((await cartRequest(other)).data.lines).toHaveLength(1);
  await expect(
    placeOrder(winner, keys[win], { ...body, simulation: "DECLINE" }),
  ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
  await expect(readOrder(other, orderId)).rejects.toMatchObject({
    status: 404,
  });
  await db
    .update(t.fragrances)
    .set({ name: "Renamed" })
    .where(eq(t.fragrances.id, fragranceId));
  expect((await readOrder(winner, orderId)).items[0].fragranceName).toBe(
    "Pearl Evening",
  );
  const cancel = () =>
    transitionOrder(admin, orderId, {
      expectedStatus: "PAID",
      status: "CANCELLED",
    });
  const cancellations = await Promise.allSettled([cancel(), cancel()]);
  expect(await dashboard(admin)).toMatchObject({
    paidRevenue: baseline.paidRevenue,
    paidCount: baseline.paidCount,
    orderCount: baseline.orderCount + 2,
  });
  expect(cancellations.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(await readOrder(winner, orderId)).toMatchObject({
    status: "CANCELLED",
    couponCode: code,
    discount: 30000,
    payment: { status: "REFUNDED", amount: 285000 },
  });
  const ledger = await movementPage(admin, id, {});
  expect(ledger.data).toMatchObject([
    { cause: "REVERSAL", delta: 1, balanceAfter: 1 },
    { cause: "SALE", delta: -1, balanceAfter: 0 },
    { cause: "ADJUSTMENT", delta: -9, balanceAfter: 1 },
    { cause: "ADJUSTMENT", delta: 10, balanceAfter: 10 },
  ]);
  expect(ledger.data[0].orderItemId).toBe(ledger.data[1].orderItemId);
  expect(ledger.data[0].orderItemId).toBeTruthy();
  await cartRequest(other, undefined, "PUT", secondVariantId, 1);
  const multi = { ...body, expected: await quoteCart(other) };
  const key = crypto.randomUUID();
  const stock = () =>
    db
      .select()
      .from(t.inventory)
      .where(inArray(t.inventory.variantId, [id, secondVariantId]))
      .orderBy(t.inventory.variantId);
  const before = await stock();
  const otherLedger = await movementPage(admin, secondVariantId, {});
  const move = inventory.moveStock;
  const fault = vi
    .spyOn(inventory, "moveStock")
    .mockImplementationOnce(async (tx, items, actorId, cause) => {
      await move(tx, [items[0]], actorId, cause);
      throw new Error("Interrupted sale");
    });
  try {
    await expect(placeOrder(other, key, multi)).rejects.toThrow(
      "Interrupted sale",
    );
  } finally {
    fault.mockRestore();
  }
  expect(await quoteCart(other)).toEqual(multi.expected);
  expect(await db.$count(t.orders, eq(t.orders.attemptKey, key))).toBe(0);
  expect(await movementPage(admin, id, {})).toEqual(ledger);
  expect(await movementPage(admin, secondVariantId, {})).toEqual(otherLedger);
  expect(await stock()).toEqual(before);
  const simultaneous = await Promise.all([
    placeOrder(other, key, multi),
    placeOrder(other, key, multi),
  ]);
  expect(simultaneous[0].order.id).toBe(simultaneous[1].order.id);
  expect(simultaneous.filter((r) => r.created)).toHaveLength(1);

  const balances = await stock();
  const items = await db
    .select()
    .from(t.orderItems)
    .where(eq(t.orderItems.orderId, simultaneous[0].order.id));
  expect(items).toHaveLength(2);
  for (const item of items) {
    const { data } = await movementPage(admin, item.variantId, {});
    const row = balances.find((r) => r.variantId === item.variantId);
    expect(data.filter((m) => m.orderItemId === item.id)).toMatchObject([
      { cause: "SALE", delta: -1 },
    ]);
    expect(row?.onHand).toBe(data.reduce((total, m) => total + m.delta, 0));
  }
  await expect(
    setCustomerStatus(admin, admin.id, {
      status: "SUSPENDED",
      reason: "Test restriction",
    }),
  ).rejects.toMatchObject({ status: 404 });
  await setCustomerStatus(admin, a.id, {
    status: "SUSPENDED",
    reason: "Test restriction",
  });
  await expect(placeOrder(a, crypto.randomUUID(), body)).rejects.toMatchObject({
    status: 403,
  });
}, 25000);

it("rolls back a prepaid cancellation when the second reversal fails", async () => {
  const { fixture, admin } = await setup();
  const buyer = await fixture.user();
  const { variantId, secondVariantId } = await fixture.catalog(admin, {
    secondStock: 1,
  });
  for (const id of [variantId, secondVariantId])
    await cartRequest(buyer, undefined, "PUT", id, 1);
  const { order } = await placeOrder(buyer, crypto.randomUUID(), {
    address,
    expected: await quoteCart(buyer),
    simulation: "APPROVE",
    method: "BPI",
  });
  const cancel = (reason?: string) =>
    transitionOrder(admin, order.id, {
      status: "CANCELLED",
      expectedStatus: "CONFIRMED",
      reason,
    });
  await expect(cancel()).rejects.toMatchObject({ code: "INVALID_STATE" });
  const snapshot = async () => ({
    receipt: await readOrder(buyer, order.id),
    stock: await db
      .select()
      .from(t.inventory)
      .where(inArray(t.inventory.variantId, [variantId, secondVariantId]))
      .orderBy(t.inventory.variantId),
    first: await movementPage(admin, variantId, {}),
    second: await movementPage(admin, secondVariantId, {}),
    activity: await db.$count(
      t.adminActivity,
      eq(t.adminActivity.actorId, admin.id),
    ),
  });
  const before = await snapshot();
  const move = inventory.moveStock;
  const fault = vi
    .spyOn(inventory, "moveStock")
    .mockImplementationOnce(async (tx, items, actorId, cause) => {
      await move(tx, [items[0]], actorId, cause);
      throw new Error("Interrupted reversal");
    });
  try {
    await expect(cancel("Private cancellation details")).rejects.toThrow(
      "Interrupted reversal",
    );
  } finally {
    fault.mockRestore();
  }
  expect(await snapshot()).toEqual(before);
  const completed = await cancel("Private cancellation details");
  expect(completed.refunds).toMatchObject([{ amount: order.total }]);
  const activity = await db
    .select()
    .from(t.adminActivity)
    .where(eq(t.adminActivity.actorId, admin.id));
  expect(activity.filter((row) => row.action === "REVERSAL")).toHaveLength(2);
  expect(
    activity.filter((row) => row.action === "ORDER_REFUNDED"),
  ).toHaveLength(1);
  expect(JSON.stringify({ completed, activity })).not.toContain(
    "Private cancellation details",
  );
});

it("restores an archived bottle once and reconciles opening stock", async () => {
  const { fixture, admin } = await setup();
  const { variantId } = fixture;
  const buyer = await fixture.user();
  await fixture.catalog(admin, { stock: 2 });
  const orderId = await fixture.purchase(buyer);
  const [item] = await db
    .select()
    .from(t.orderItems)
    .where(eq(t.orderItems.orderId, orderId));
  await writeCatalog(admin, "PATCH", "variants", variantId, undefined, {
    archived: true,
  });
  const cancel = () =>
    transitionOrder(admin, orderId, {
      expectedStatus: "PAID",
      status: "CANCELLED",
    });
  expect(await cancel()).toMatchObject({
    customerId: buyer.id,
    payment: { status: "REFUNDED" },
  });
  const snapshot = async () => {
    const [balance] = await db
      .select()
      .from(t.inventory)
      .where(eq(t.inventory.variantId, variantId));
    return {
      onHand: balance.onHand,
      movements: (await movementPage(admin, variantId, {})).data,
    };
  };
  const restored = await snapshot();
  expect(restored).toMatchObject({
    onHand: 2,
    movements: [
      {
        cause: "REVERSAL",
        actorId: admin.id,
        orderItemId: item.id,
        delta: 1,
        balanceAfter: 2,
      },
      {
        cause: "SALE",
        actorId: buyer.id,
        orderItemId: item.id,
        delta: -1,
        balanceAfter: 1,
      },
      {
        cause: "ADJUSTMENT",
        actorId: admin.id,
        orderItemId: null,
        delta: 2,
        balanceAfter: 2,
      },
    ],
  });
  await expect(cancel()).rejects.toMatchObject({ code: "INVALID_STATE" });
  expect(await snapshot()).toEqual(restored);
});

it("review moderation requires delivery and preserves private history", async () => {
  const { fixture, admin } = await setup();
  const { fragranceId, secondVariantId } = fixture;
  await fixture.catalog(admin, { stock: 2, secondStock: 2 });
  const cancelled = await fixture.user();
  await transitionOrder(admin, await fixture.purchase(cancelled), {
    expectedStatus: "PAID",
    status: "CANCELLED",
  });
  const reviewer = await fixture.user();
  const paid = await fixture.purchase(reviewer);
  await ship(admin, paid);
  const productPath = ["fragrances", fragranceId];
  const reviewPath = [...productPath, "reviews"];
  const draft = { rating: 4, body: "A soft dry down." };
  const submit = (actor: typeof reviewer) =>
    storeRequest(actor, "POST", reviewPath, {}, draft);
  await expect(submit(reviewer)).rejects.toMatchObject({
    code: "REVIEW_INELIGIBLE",
    status: 422,
  });
  const delivered = await transitionOrder(admin, paid, {
    expectedStatus: "SHIPPED",
    status: "DELIVERED",
  });
  expect(delivered.trackingRef).toBe("HN-0123");
  expect(delivered.events.map((e) => e.sequence)).toEqual([1, 2, 3, 4]);
  await expect(submit(cancelled)).rejects.toMatchObject({
    code: "REVIEW_INELIGIBLE",
  });
  await expect(submit(admin)).rejects.toMatchObject({ status: 403 });
  const attempts = await Promise.allSettled([
    submit(reviewer),
    submit(reviewer),
  ]);
  expect(attempts.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(attempts.find((r) => r.status === "rejected")).toMatchObject({
    reason: { code: "DUPLICATE", status: 409 },
  });
  const mineReviews = (actor: typeof reviewer) =>
    storeRequest(actor, "GET", ["me", "reviews"], {}, undefined);
  expect((await mineReviews(cancelled)).data).toEqual([]);
  const [review] = await db
    .select()
    .from(t.reviews)
    .where(eq(t.reviews.fragranceId, fragranceId));
  const visible = {
    ...draft,
    alias: "Buyer ••••" + review.id.slice(-4),
    sizeMl: 50,
    concentration: "EDP",
    longevity: null,
    projection: null,
    scentAccuracy: null,
    helpfulCount: 0,
    media: [],
    fragranceId,
    id: review.id,
    createdAt: review.createdAt.toISOString(),
  };
  expect((await mineReviews(reviewer)).data).toEqual([
    { ...visible, status: "PENDING" },
  ]);
  const published = () => storeRequest(null, "GET", reviewPath, {}, undefined);
  const detail = () => storeRequest(null, "GET", productPath, {}, undefined);
  const compared = async (actor: typeof reviewer | null) =>
    (await comparisonCatalog(actor)).find((item) => item.id === fragranceId);
  await saveFragrance(reviewer, fragranceId, true);
  expect(await compared(reviewer)).toMatchObject({
    saved: true,
    ratingCount: 0,
    averageRating: null,
  });
  expect((await compared(cancelled))?.saved).toBe(false);
  expect((await compared(admin))?.saved).toBeUndefined();
  expect((await published()).data).toEqual([]);
  expect((await detail()).data).toMatchObject({
    ratingCount: 0,
    averageRating: null,
  });
  const manage = (actor: typeof reviewer, status: string) =>
    storeRequest(
      actor,
      "PATCH",
      ["admin", "reviews", review.id],
      {},
      status === "REJECTED"
        ? { status, reason: "Contains personal details" }
        : { status },
    );
  await expect(manage(reviewer, "APPROVED")).rejects.toMatchObject({
    status: 403,
  });
  await expect(manage(admin, "APPROVED")).resolves.toMatchObject({
    data: {
      status: "APPROVED",
      moderatedBy: admin.id,
      moderatedAt: expect.any(String),
      customerId: reviewer.id,
    },
  });
  const queue = await reviewHistory(admin, { status: "APPROVED" }, true);
  expect(queue.data).toContainEqual(
    expect.objectContaining({
      id: review.id,
      customerId: reviewer.id,
      moderatedBy: admin.id,
      moderatedAt: expect.any(Date),
    }),
  );
  await expect(reviewHistory(reviewer, {}, true)).rejects.toMatchObject({
    status: 403,
  });
  expect((await published()).data).toEqual([visible]);
  expect(await compared(null)).toMatchObject({
    ratingCount: 1,
    averageRating: 4,
  });
  expect((await detail()).data).toMatchObject({
    ratingCount: 1,
    averageRating: 4,
  });
  expect(
    await storeRequest(
      null,
      "GET",
      reviewPath,
      { page: "2", pageSize: "1" },
      undefined,
    ),
  ).toEqual({
    data: [],
    meta: { page: 2, pageSize: 1, total: 1, totalPages: 1 },
  });
  await manage(admin, "REJECTED");
  expect((await compared(null))?.ratingCount).toBe(0);
  expect((await published()).data).toEqual([]);
  expect((await detail()).data).toMatchObject({
    ratingCount: 0,
    averageRating: null,
  });
  expect((await mineReviews(reviewer)).data).toEqual([
    { ...visible, status: "REJECTED" },
  ]);
  await expect(submit(reviewer)).rejects.toMatchObject({ code: "DUPLICATE" });
  await manage(admin, "APPROVED");
  // The aggregate spans pages and excludes pending submissions.
  for (const rating of [5, 4]) {
    const buyer = await fixture.user();
    await deliver(
      admin,
      await fixture.purchase(buyer, { id: secondVariantId }),
    );
    await storeRequest(buyer, "POST", reviewPath, {}, { ...draft, rating });
    const [pending] = await db
      .select()
      .from(t.reviews)
      .where(eq(t.reviews.customerId, buyer.id));
    expect((await detail()).data).toMatchObject({
      ratingCount: rating === 5 ? 1 : 2,
      averageRating: rating === 5 ? 4 : 4.5,
    });
    await storeRequest(
      admin,
      "PATCH",
      ["admin", "reviews", pending.id],
      {},
      { status: "APPROVED" },
    );
  }
  expect((await detail()).data).toMatchObject({
    ratingCount: 3,
    averageRating: 4.3,
  });
  expect(
    await storeRequest(
      null,
      "GET",
      reviewPath,
      { page: "3", pageSize: "1" },
      undefined,
    ),
  ).toMatchObject({
    data: [visible],
    meta: { total: 3, totalPages: 3 },
  });
  await setCustomerStatus(admin, reviewer.id, {
    status: "SUSPENDED",
    reason: "Test restriction",
  });
  await expect(submit(reviewer)).rejects.toMatchObject({ status: 403 });
  await setCustomerStatus(admin, reviewer.id, { status: "ACTIVE" });
  await db
    .update(t.fragrances)
    .set({ status: "ARCHIVED" })
    .where(eq(t.fragrances.id, fragranceId));
  await expect(published()).rejects.toMatchObject({ status: 404 });
  await expect(submit(reviewer)).rejects.toMatchObject({ status: 404 });

  expect(await mineReviews(reviewer)).toMatchObject({
    data: [{ ...visible, status: "APPROVED" }],
    meta: { total: 1 },
  });
});

it("sales include the first Manila midnight and reflect later refunds", async () => {
  const { fixture, admin } = await setup();
  await fixture.catalog(admin);
  const buyer = await fixture.user();
  const period = await emptySalesPeriod();
  const from = period.from.toISOString();
  const to = period.to.toISOString();
  const orderId = await fixture.purchase(buyer, { createdAt: period.from });
  await fixture.purchase(await fixture.user(), {
    simulation: "DECLINE",
    createdAt: period.to,
  });
  const unused = await emptySalesPeriod();
  expect(unused.to.getTime()).toBeLessThan(period.from.getTime());
  const report = (actor: typeof admin | null, query = { from, to }) =>
    storeRequest(actor, "GET", ["admin", "analytics"], query, undefined);
  await expect(report(null)).rejects.toMatchObject({ status: 401 });
  await expect(report(buyer)).rejects.toMatchObject({ status: 403 });
  await expect(report({ ...admin, status: "SUSPENDED" })).rejects.toMatchObject(
    {
      status: 403,
    },
  );
  await expect(report(admin, { from: to, to })).rejects.toMatchObject({
    name: "ZodError",
  });
  const empty = {
    currency: "PHP",
    paidRevenue: 0,
    orderCount: 0,
    paidCount: 0,
  };
  expect(
    (
      await report(admin, {
        from: new Date(period.previous + "T00:00:00+08:00").toISOString(),
        to: from,
      })
    ).data,
  ).toEqual(empty);
  expect((await report(admin)).data).toEqual({
    currency: "PHP",
    paidRevenue: 315000,
    orderCount: 1,
    paidCount: 1,
  });
  const both = { from, to: new Date(period.to.getTime() + 1).toISOString() };
  expect((await report(admin, both)).data).toEqual({
    currency: "PHP",
    paidRevenue: 315000,
    orderCount: 2,
    paidCount: 1,
  });

  await transitionOrder(admin, orderId, {
    expectedStatus: "PAID",
    status: "CANCELLED",
  });
  expect((await report(admin, both)).data).toEqual({
    ...empty,
    orderCount: 2,
  });

  expect((await report(admin)).data).toEqual({ ...empty, orderCount: 1 });
});

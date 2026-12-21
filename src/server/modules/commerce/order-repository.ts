import { and, desc, eq, gte, lt, sql, type SQL } from "drizzle-orm";
import type { Actor } from "../../auth/policy";
import * as t from "../../db/schema";
import { type Tx } from "../catalog/repository";
import { found } from "../catalog/model";
import type {
  OrderStatus,
  Address,
  Quote,
  PaymentMethod,
} from "../../../contracts/commerce";
import type { placement } from "./model";
import type { Bottle } from "./shopping-repository";

export async function orderMetrics(
  connection: Pick<Tx, "select">,
  interval?: { from: string; to: string },
) {
  const refunded = connection
    .select({
      paymentId: t.refunds.paymentId,
      total: sql`sum(${t.refunds.amount})`.as("total_refunded"),
    })
    .from(t.refunds)
    .groupBy(t.refunds.paymentId)
    .as("refunded");
  const retained = sql`${t.payments.amount} - coalesce(${refunded.total}, 0)`;
  const paid = sql`${t.payments.collectedAt} is not null and ${retained} > 0`;
  const [row] = await connection
    .select({
      orderCount: sql<number>`count(*)`.mapWith(Number),
      paidCount: sql<number>`count(*) filter (where ${paid})`.mapWith(Number),
      paidRevenue:
        sql<number>`coalesce(sum(${retained}) filter (where ${paid}), 0)`.mapWith(
          Number,
        ),
    })
    .from(t.orders)
    .innerJoin(t.payments, eq(t.orders.id, t.payments.orderId))
    .leftJoin(refunded, eq(t.payments.id, refunded.paymentId))
    .where(
      interval &&
        and(
          gte(t.orders.createdAt, new Date(interval.from)),
          lt(t.orders.createdAt, new Date(interval.to)),
        ),
    );
  return { currency: "PHP" as const, ...row };
}

const projection = {
  id: t.orders.id,
  customerId: t.orders.customerId,
  createdAt: t.orders.createdAt,
  status: t.orders.status,
  trackingRef: t.orders.trackingRef,
  currency: t.orders.currency,
  subtotal: t.orders.subtotal,
  discount: t.orders.discount,
  shipping: t.orders.shipping,
  total: t.orders.total,
  payment: {
    reference: t.payments.id,
    method: t.payments.method,
    createdAt: t.payments.createdAt,
    collectedAt: t.payments.collectedAt,
    status: t.payments.status,
    provider: t.payments.provider,
    amount: t.payments.amount,
    refundedAt: t.payments.refundedAt,
  },
};
function present(
  {
    customerId,
    payment,
    createdAt,
    ...fields
  }: Awaited<ReturnType<typeof summaries>>[number],
  viewer: Actor,
) {
  return {
    ...fields,
    ...(viewer.role === "ADMIN" ? { customerId } : {}),
    createdAt: createdAt.toISOString(),
    payment: {
      ...payment,
      createdAt: payment.createdAt.toISOString(),
      collectedAt: payment.collectedAt?.toISOString() ?? null,
      refundedAt: payment.refundedAt?.toISOString() ?? null,
    },
  };
}
function scope(viewer: Actor) {
  return viewer.role === "ADMIN"
    ? undefined
    : eq(t.orders.customerId, viewer.id);
}
function summaries(tx: Tx, where: SQL | undefined) {
  return tx
    .select(projection)
    .from(t.orders)
    .innerJoin(t.payments, eq(t.orders.id, t.payments.orderId))
    .where(where)
    .orderBy(desc(t.orders.createdAt), t.orders.id);
}
export async function listReceipts(
  tx: Tx,
  viewer: Actor,
  {
    page,
    pageSize,
    customerId,
    status,
  }: {
    page: number;
    pageSize: number;
    customerId?: string;
    status?: OrderStatus;
  },
) {
  const where = and(
    scope(viewer),
    customerId === undefined ? undefined : eq(t.orders.customerId, customerId),
    status && eq(t.orders.status, status),
  );
  const rows = await summaries(tx, where)
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const total = await tx.$count(t.orders, where);
  return {
    data: rows.map((r) => present(r, viewer)),
    meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}
export async function receipt(tx: Tx, id: string, viewer: Actor) {
  const where = and(scope(viewer), eq(t.orders.id, id));
  const row = found((await summaries(tx, where))[0]);
  const [shipping] = await tx
    .select({ address: t.orders.address, couponCode: t.orders.couponCode })
    .from(t.orders)
    .where(eq(t.orders.id, id));
  const items = await purchasedItems(tx, id);
  const refunds = await refundHistory(tx, row.payment.reference);
  const events = await tx
    .select()
    .from(t.orderEvents)
    .where(eq(t.orderEvents.orderId, id))
    .orderBy(t.orderEvents.sequence);
  return {
    ...present(row, viewer),
    address: shipping.address,
    couponCode: shipping.couponCode,
    refunds: refunds.map(({ reference, amount, createdAt }) => ({
      reference,
      amount,
      createdAt: createdAt.toISOString(),
    })),
    items: items.map(
      ({
        id,
        variantId,
        sku,
        brandName,
        fragranceName,
        concentration,
        sizeMl,
        unitPrice,
        quantity,
        lineTotal,
      }) => ({
        id,
        variantId,
        sku,
        brandName,
        fragranceName,
        concentration,
        sizeMl,
        unitPrice,
        quantity,
        lineTotal,
      }),
    ),
    events: events.map(({ sequence, status, createdAt, trackingRef }) => ({
      sequence,
      status,
      trackingRef,
      createdAt: createdAt.toISOString(),
    })),
  };
}
export async function prior(tx: Tx, customerId: string, key: string) {
  const [row] = await tx
    .select({ id: t.orders.id, requestHash: t.orders.requestHash })
    .from(t.orders)
    .where(
      and(eq(t.orders.customerId, customerId), eq(t.orders.attemptKey, key)),
    );
  return row;
}
export async function insertOrder(
  tx: Tx,
  customerId: string,
  attemptKey: string,
  requestHash: string,
  address: Address,
  quote: Quote,
  { status, payment }: ReturnType<typeof placement>,
  method: PaymentMethod | undefined,
  rows: Bottle[],
  couponId?: string,
) {
  const { subtotal, shipping, discount, total } = quote;
  const [order] = await tx
    .insert(t.orders)
    .values({
      customerId,
      attemptKey,
      requestHash,
      couponId,
      couponCode: quote.couponCode,
      address,
      status,
      subtotal,
      shipping,
      discount,
      total,
    })
    .returning({ id: t.orders.id });
  const orderId = order.id;
  const items = await tx
    .insert(t.orderItems)
    .values(
      rows.map(
        ({
          variantId,
          sku,
          brandName,
          name,
          concentration,
          sizeMl,
          unitPrice,
          quantity,
        }) => ({
          orderId,
          variantId,
          sku,
          brandName,
          fragranceName: name,
          concentration,
          sizeMl,
          unitPrice,
          quantity,
          lineTotal: unitPrice * quantity,
        }),
      ),
    )
    .returning();
  await tx.insert(t.payments).values({
    orderId,
    status: payment,
    method,
    amount: total,
    collectedAt: payment === "PAID" ? sql`now()` : null,
  });
  await tx
    .insert(t.orderEvents)
    .values({ orderId, actorId: customerId, sequence: 1, status });
  return { orderId, items };
}
export async function lockOrder(tx: Tx, id: string) {
  return found(
    (
      await tx
        .select({ status: t.orders.status, trackingRef: t.orders.trackingRef })
        .from(t.orders)
        .where(eq(t.orders.id, id))
        .for("update")
    )[0],
  );
}
export function purchasedItems(tx: Tx, id: string) {
  return tx
    .select()
    .from(t.orderItems)
    .where(eq(t.orderItems.orderId, id))
    .orderBy(t.orderItems.variantId);
}
export async function lockPayment(tx: Tx, orderId: string) {
  const [payment] = await tx
    .select()
    .from(t.payments)
    .where(eq(t.payments.orderId, orderId))
    .for("update");
  return found(payment);
}
export function refundHistory(tx: Tx, paymentId: string) {
  return tx
    .select({
      reference: t.refunds.id,
      amount: t.refunds.amount,
      createdAt: t.refunds.createdAt,
      sourceId: t.refunds.sourceId,
    })
    .from(t.refunds)
    .where(eq(t.refunds.paymentId, paymentId))
    .orderBy(t.refunds.createdAt, t.refunds.id);
}
export async function recordRefund(
  tx: Tx,
  refund: typeof t.refunds.$inferInsert,
  full: boolean,
) {
  await tx.insert(t.refunds).values(refund);
  await tx
    .update(t.payments)
    .set({
      status: full ? "REFUNDED" : "PARTIALLY_REFUNDED",
      refundedAt: full ? sql`now()` : null,
    })
    .where(eq(t.payments.id, refund.paymentId));
}
export function settleCash(tx: Tx, paymentId: string, collected: boolean) {
  return tx
    .update(t.payments)
    .set({
      status: collected ? "PAID" : "VOIDED",
      collectedAt: collected ? sql`now()` : null,
    })
    .where(eq(t.payments.id, paymentId));
}
export function recordInspection(
  tx: Tx,
  line: typeof t.inspectionLines.$inferInsert,
) {
  return tx
    .insert(t.inspectionLines)
    .values(line)
    .onConflictDoNothing()
    .returning({ id: t.inspectionLines.id });
}
export async function recordTransition(
  tx: Tx,
  orderId: string,
  actorId: string,
  status: OrderStatus,
  trackingRef: string | null,
) {
  await tx
    .update(t.orders)
    .set({ status, trackingRef })
    .where(eq(t.orders.id, orderId));
  const sequence =
    1 + (await tx.$count(t.orderEvents, eq(t.orderEvents.orderId, orderId)));
  await tx
    .insert(t.orderEvents)
    .values({ sequence, orderId, actorId, status, trackingRef });
}

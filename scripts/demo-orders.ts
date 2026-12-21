import { destination, impression } from "./demo-stories";
import {
  paymentMethods,
  allowed,
  type OrderStatus,
} from "../src/contracts/commerce";
import * as t from "../src/server/db/schema";
import {
  adjust,
  moveStock,
  returnToStock,
} from "../src/server/modules/catalog/inventory";
import type { Tx } from "../src/server/modules/catalog/repository";
import { appendActivity } from "../src/server/modules/commerce/activity-repository";
import {
  hash,
  makeQuote,
  requestHash,
} from "../src/server/modules/commerce/model";
import {
  allocateUnits,
  amountDue,
} from "../src/server/modules/commerce/refund-math";
import type { insertCatalog } from "./demo-catalog";
import type { PreparedDemo } from "./demo-data";
import { fixtureId } from "./demo-prepare";

const day = 86400000;
const minute = 60000;
const flow: OrderStatus[] = ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"];
function path(index: number): OrderStatus[] {
  if (index < 65) return flow;
  if (index < 73) return flow.slice(0, 1);
  if (index < 79) return flow.slice(0, 2);
  if (index < 84) return flow.slice(0, 3);
  if (index < 89) return ["CONFIRMED", "CANCELLED"];
  if (index < 94) return ["PAYMENT_FAILED"];
  return [
    ...flow.slice(0, 3),
    "DELIVERY_FAILED",
    ...(index < 97 ? [] : ["RETURNED" as const]),
  ];
}

type Products = Awaited<ReturnType<typeof insertCatalog>>;
type User = typeof t.user.$inferSelect;
type Coupon = typeof t.coupons.$inferSelect;

export async function insertOrders(
  tx: Tx,
  prepared: PreparedDemo,
  anchor: Date,
  users: User[],
  products: Products,
  coupons: Coupon[],
  baseline: Map<string, number>,
) {
  const [operator, catalog, ...buyers] = users;
  const id = (key: string) => fixtureId(prepared.namespace, key);
  const orders: string[] = [],
    reviews: string[] = [],
    cases: string[] = [];
  const start = new Date(anchor.getTime() + 8 * 3600000)
    .toISOString()
    .slice(0, 10);
  const firstDay = Date.parse(start + "T07:00:00+08:00") - 30 * day;
  const plans = Array.from({ length: 100 }, (_, i) => {
    const sequence = path(i);
    const status = sequence[sequence.length - 1];
    const orderId = id("order" + i);
    const customerId = buyers[i % 35].id;
    const method =
      status === "PAYMENT_FAILED"
        ? "GCASH"
        : paymentMethods[i % paymentMethods.length];
    const dateIndex = Math.floor((29 * Math.min(i, 64)) / 64);
    const minutes =
      i < 64
        ? (i - Math.ceil((dateIndex * 64) / 29)) * 275 + (i % 37)
        : (i - 64) * 24 + (i % 7);
    const createdAt = new Date(firstDay + dateIndex * day + minutes * minute);
    const claim = i >= 59 && i < 65;
    const completed = claim && i < 62;
    const quantity = i === 60 || i === 61 ? 2 : 1;
    // Reversals need interim stock even when the original catalog is sold out.
    const product = completed || i >= 84 ? 6 + (i % 6) : i % 12;
    const items = (i < 25 ? [i % 12, (i + 5) % 12] : [product]).map((p, j) => {
      const { fragranceId, ...item } = products[p][Math.floor(i / 12) % 2];
      return {
        fragranceId,
        line: {
          ...item,
          orderId,
          id: id("line" + i + "-" + j),
          quantity,
          lineTotal: item.unitPrice * quantity,
        },
      };
    });
    return {
      i,
      sequence,
      status,
      orderId,
      customerId,
      method,
      createdAt,
      claim,
      completed,
      items,
    };
  });
  // Each opening movement supplies the net withdrawals from that SKU.
  const initial = new Map<string, number>();
  for (const { status, completed, items } of plans) {
    if (["CANCELLED", "PAYMENT_FAILED", "RETURNED"].includes(status)) continue;
    for (const { line } of items)
      initial.set(
        line.variantId,
        (initial.get(line.variantId) ?? 0) +
          line.quantity -
          (completed ? 1 : 0),
      );
  }
  for (const [i, product] of products.entries())
    for (const { variantId } of product) {
      const delta = (initial.get(variantId) ?? 0) + (i >= 6 ? 12 : 0);
      if (!delta) continue;
      const expectedOnHand = baseline.get(variantId) ?? 0;
      const reason = "Demo opening stock";
      const occurredAt = new Date(firstDay - minute);
      await adjust(
        tx,
        variantId,
        catalog.id,
        { delta, expectedOnHand, reason },
        occurredAt,
      );
      await appendActivity(tx, {
        actor: catalog,
        source: "DEMO",
        category: "INVENTORY",
        action: "STOCK_ADJUSTED",
        targetId: variantId,
        after: { delta },
        reason,
        reasonCategory: "ADJUSTMENT",
        occurredAt,
      });
    }

  let revenue = 0,
    paid = 0;
  for (const {
    i,
    sequence,
    status,
    orderId,
    customerId,
    method,
    createdAt,
    claim,
    completed,
    items,
  } of plans) {
    orders.push(orderId);
    const lines = items.map((r) => r.line);
    const coupon = i % 5 === 0 ? coupons[0] : undefined;
    const quote = makeQuote(lines, coupon, createdAt);
    const { shipping, total, subtotal, discount, couponCode } = quote;
    const address = destination(i % 35);
    const failed = status === "PAYMENT_FAILED";
    const trackingRef = sequence.includes("SHIPPED") ? "HN-DEMO-" + i : null;
    const interval = i < 64 ? 90 : 12;
    const at = (n: number) =>
      new Date(createdAt.getTime() + n * interval * minute);
    const final = at(sequence.length - 1);
    const voided =
      status === "CANCELLED" ||
      status === "DELIVERY_FAILED" ||
      status === "RETURNED";
    const collectedAt = failed
      ? null
      : method !== "COD"
        ? createdAt
        : status === "DELIVERED"
          ? final
          : null;
    const reversed = status === "RETURNED" || status === "CANCELLED";
    const refundAt = completed
      ? at(11)
      : reversed && collectedAt
        ? final
        : null;
    const units = allocateUnits({ items: lines, discount });
    const amount = completed
      ? amountDue(units, new Set(), new Set([units[0].key]), shipping)
      : refundAt
        ? total
        : 0;
    const paymentId = id("payment" + i);
    const full = amount === total;
    const paymentStatus = failed
      ? "FAILED"
      : full
        ? "REFUNDED"
        : amount
          ? "PARTIALLY_REFUNDED"
          : collectedAt
            ? "PAID"
            : voided
              ? "VOIDED"
              : "UNPAID";
    if (collectedAt && !full) {
      paid++;
      revenue += total - amount;
    }
    await tx.insert(t.orders).values({
      id: orderId,
      customerId,
      createdAt,
      attemptKey: id("attempt" + i),
      requestHash: requestHash({
        address,
        method,
        expected: quote,
        simulation: failed ? "DECLINE" : "APPROVE",
      }),
      subtotal,
      shipping,
      total,
      discount,
      couponCode,
      couponId: coupon?.id,
      address,
      status,
      trackingRef,
    });
    await tx.insert(t.orderItems).values(lines);
    await tx.insert(t.payments).values({
      id: paymentId,
      orderId,
      createdAt,
      amount: total,
      method,
      status: paymentStatus,
      collectedAt,
      refundedAt: full ? refundAt : null,
    });
    for (const [n, step] of sequence.entries()) {
      const previous = sequence[n - 1];
      if (n && !allowed[previous].includes(step))
        throw Error("Invalid demo transition");
      await tx.insert(t.orderEvents).values({
        orderId,
        actorId: n ? operator.id : customerId,
        sequence: n + 1,
        status: step,
        createdAt: at(n),
        trackingRef: n >= 2 ? trackingRef : null,
      });
      if (n)
        await appendActivity(tx, {
          actor: operator,
          source: "DEMO",
          category: "ORDER",
          action: step,
          targetId: orderId,
          before: { status: previous },
          after: { status: step },
          occurredAt: at(n),
        });
    }
    if (!failed) await moveStock(tx, lines, customerId, "SALE", createdAt);
    const line = lines[0];
    const refundId = id("settlement" + i);
    const reason = "Demo receipt verified";
    if (refundAt) {
      await tx.insert(t.refunds).values({
        paymentId,
        actorId: operator.id,
        sourceId: completed ? refundId : status + ":" + orderId,
        amount,
        createdAt: refundAt,
        reason,
      });
      await appendActivity(tx, {
        actor: operator,
        source: "DEMO",
        category: "REFUND",
        action: "ORDER_REFUNDED",
        targetId: orderId,
        reason,
        reasonCategory: completed ? "RETURN" : status,
        after: { amount },
        occurredAt: refundAt,
      });
    }
    if (status === "CANCELLED")
      await moveStock(tx, lines, operator.id, "REVERSAL", final);
    if (status === "RETURNED" || completed) {
      const inspection = id("inspection" + i);
      const inspectedAt = completed ? at(10) : final;
      await tx.insert(t.inspectionLines).values({
        id: inspection,
        orderItemId: line.id,
        resellable: 1,
        damaged: 0,
      });
      await returnToStock(
        tx,
        inspection,
        line.id,
        line.variantId,
        operator.id,
        1,
        inspectedAt,
      );
      await appendActivity(tx, {
        actor: operator,
        source: "DEMO",
        category: "INSPECTION",
        action: "INSPECTED",
        targetId: inspection,
        after: { resellable: 1 },
        occurredAt: inspectedAt,
      });
    }
    if (completed || reversed)
      await appendActivity(tx, {
        actor: operator,
        source: "DEMO",
        category: "INVENTORY",
        action: completed ? "RETURN" : status,
        targetId: line.variantId,
        after: { delta: 1 },
        occurredAt: completed ? at(10) : final,
      });
    if (claim) {
      const caseId = id("case" + i);
      cases.push(caseId);
      const actions: (typeof t.returnEvents.$inferInsert.action)[] = completed
        ? ["SUBMIT", "APPROVE", "SHIP", "RECEIVE", "INSPECT", "REFUND"]
        : i === 62
          ? ["SUBMIT", "APPROVE", "SHIP", "RECEIVE"]
          : i === 63
            ? ["SUBMIT", "REJECT"]
            : ["SUBMIT", "REJECT", "APPEAL"];
      const draft = {
        lines: [{ variantId: line.variantId, quantity: 1 }],
        reason: "Wrong size",
        explanation: "One unopened bottle is the wrong size.",
      };
      await tx.insert(t.returnCases).values({
        id: caseId,
        orderId,
        customerId,
        createdAt: at(6),
        attemptKey: id("claim" + i),
        requestHash: hash(JSON.stringify([orderId, draft])),
        status: completed
          ? "INSPECTED"
          : i === 62
            ? "RECEIVED"
            : i === 63
              ? "REJECTED"
              : "APPEALED",
        revision: actions.length,
        reason: draft.reason,
        explanation: draft.explanation,
      });
      for (const [n, action] of actions.entries()) {
        const buyer = ["SUBMIT", "SHIP", "APPEAL"].includes(action);
        const note =
          action === "REJECT"
            ? "The size matches the receipt."
            : action === "APPEAL"
              ? "Please compare the box label."
              : action === "REFUND"
                ? reason
                : null;
        await tx.insert(t.returnEvents).values({
          id: action === "REFUND" ? refundId : id("event" + i + "-" + n),
          caseId,
          actorId: buyer ? customerId : operator.id,
          revision: n + 1,
          action,
          reason: note,
          trackingRef: action === "SHIP" ? "DEMO-RETURN-" + i : null,
          amount: action === "REFUND" ? amount : null,
          quantity: action === "REFUND" ? 1 : null,
          createdAt: at(6 + n),
        });
        if (!buyer && action !== "REFUND" && action !== "INSPECT")
          await appendActivity(tx, {
            actor: operator,
            source: "DEMO",
            category: "RETURN",
            action: "RETURN_" + action,
            targetId: caseId,
            occurredAt: at(6 + n),
            reason: note ?? undefined,
            reasonCategory: note ? action : null,
          });
      }
      await tx.insert(t.returnUnits).values({
        caseId,
        orderItemId: line.id,
        ordinal: 1,
        condition: completed ? "RESALE" : null,
        authorization: completed ? id("event" + i + "-4") : null,
        settlement: completed ? refundId : null,
      });
    }
    if (status === "DELIVERED")
      for (const { line, fragranceId } of items) {
        const index = reviews.length;
        const review = id("review" + index);
        reviews.push(review);
        const status =
          index < 75 ? "APPROVED" : index < 85 ? "PENDING" : "REJECTED";
        const moderatedAt = status === "PENDING" ? null : at(16);
        const comment = impression(
          products.findIndex((pair) => pair[0].fragranceId === fragranceId),
          index,
        );
        await tx.insert(t.reviews).values({
          id: review,
          customerId,
          fragranceId,
          orderItemId: line.id,
          rating: 3 + (index % 3),
          ...(comment
            ? {
                longevity: 3 + (index % 3),
                projection: 2 + (index % 4),
                scentAccuracy: 4 + (index % 2),
              }
            : {}),
          body: comment,
          status,
          createdAt: at(14),
          moderatedAt,
          moderatedBy: moderatedAt ? operator.id : null,
        });
        if (moderatedAt)
          await appendActivity(tx, {
            actor: operator,
            source: "DEMO",
            category: "MODERATION",
            action: "REVIEW_" + status,
            targetId: review,
            after: { status },
            occurredAt: moderatedAt,
            reason: status === "REJECTED" ? "Duplicate wording" : undefined,
            reasonCategory: status === "REJECTED" ? "REJECTED" : null,
          });
        if (index === 0 || index === 2) {
          const media = prepared.media;
          const files = index === 0 ? [media[0], media[2]] : [media[1]];
          await tx.insert(t.media).values(
            files.map((file, position) => ({
              ...file,
              ownerId: customerId,
              purpose: "REVIEW" as const,
              createdAt: at(13),
              reviewId: review,
              position,
            })),
          );
        }
      }
  }
  return { orders, reviews, cases, revenue, paid };
}

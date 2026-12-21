import type { Actor } from "../../auth/policy";
import type { Transition } from "../../../contracts/commerce";
import { CatalogError } from "../catalog/model";
import { moveStock, returnToStock } from "../catalog/inventory";
import type { Tx } from "../catalog/repository";
import * as repo from "./order-repository";
import { appendActivity } from "./activity-repository";
import { lockStock } from "./shopping-repository";

type RefundInput = {
  orderId: string;
  sourceId: string;
  actorId: string;
  reason: string;
  amount: number;
};

export async function refund(tx: Tx, input: RefundInput) {
  const { orderId, amount, sourceId, actorId, reason } = input;
  if (amount === 0) return 0;
  const payment = await repo.lockPayment(tx, orderId);
  const refunds = await repo.refundHistory(tx, payment.id);
  const remaining =
    payment.amount - refunds.reduce((sum, row) => sum + row.amount, 0);
  if (
    !payment.collectedAt ||
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    amount > remaining ||
    refunds.some((row) => row.sourceId === sourceId)
  )
    throw new CatalogError(
      "INVALID_STATE",
      "This payment cannot be refunded for that amount.",
    );
  await repo.recordRefund(
    tx,
    { paymentId: payment.id, sourceId, actorId, reason, amount },
    amount === remaining,
  );
  return amount;
}

type InspectionLine = {
  id: string;
  orderItemId: string;
  variantId: string;
  resellable: number;
  damaged?: number;
};

export async function restock(tx: Tx, line: InspectionLine, actorId: string) {
  const { id, orderItemId, variantId, resellable, damaged = 0 } = line;
  const [saved] = await repo.recordInspection(tx, {
    id,
    orderItemId,
    resellable,
    damaged,
  });
  if (!saved)
    throw new CatalogError(
      "INVALID_STATE",
      "This inspection has already been recorded.",
    );
  if (resellable)
    await returnToStock(tx, id, orderItemId, variantId, actorId, resellable);
}

async function restore(
  tx: Tx,
  orderId: string,
  actor: Actor,
  inspections: Transition["inspections"],
) {
  const items = await repo.purchasedItems(tx, orderId);
  await lockStock(
    tx,
    items.map((item) => item.variantId),
  );
  if (!inspections) {
    await moveStock(tx, items, actor.id, "REVERSAL");
  }
  const lines = new Map(inspections?.map((line) => [line.orderItemId, line]));
  for (const item of items) {
    let targetId = item.variantId;
    let delta = item.quantity;
    if (inspections) {
      const line = lines.get(item.id);
      if (
        !line ||
        inspections.length !== items.length ||
        line.resellable + line.damaged !== item.quantity
      )
        throw new CatalogError(
          "INVALID_STATE",
          "Inspect every bottle in this shipment exactly once.",
        );
      targetId = crypto.randomUUID();
      await restock(
        tx,
        { ...line, id: targetId, variantId: item.variantId },
        actor.id,
      );
      await appendActivity(tx, {
        actor,
        category: "INSPECTION",
        action: "SHIPMENT_INSPECTED",
        targetId,
        after: { resellable: line.resellable, damaged: line.damaged },
      });
      delta = line.resellable;
    }
    if (delta)
      await appendActivity(tx, {
        actor,
        category: "INVENTORY",
        action: inspections ? "RETURN_TO_STOCK" : "REVERSAL",
        targetId,
        after: { delta },
      });
  }
}

export async function settleTransition(
  tx: Tx,
  orderId: string,
  actor: Actor,
  change: Transition,
) {
  const { status, reason, expectedStatus } = change;
  const payment = await repo.lockPayment(tx, orderId);
  let paymentStatus = payment.status;
  const restoreStock = status === "CANCELLED" || status === "RETURNED";
  if (
    payment.status === "UNPAID" &&
    (status === "CANCELLED" ||
      status === "DELIVERY_FAILED" ||
      status === "DELIVERED")
  ) {
    const collected = status === "DELIVERED";
    await repo.settleCash(tx, payment.id, collected);
    paymentStatus = collected ? "PAID" : "VOIDED";
  } else if (restoreStock && payment.status === "PAID") {
    if (payment.method && !reason)
      throw new CatalogError(
        "INVALID_STATE",
        "Explain why this payment is being refunded.",
      );
    const amount = await refund(tx, {
      orderId,
      sourceId: status + ":" + orderId,
      actorId: actor.id,
      reason: reason ?? "Order cancelled",
      amount: payment.amount,
    });
    paymentStatus = "REFUNDED";
    await appendActivity(tx, {
      actor,
      category: "REFUND",
      action: "ORDER_REFUNDED",
      targetId: orderId,
      after: { amount },
      reasonCategory: status,
    });
  }
  if (restoreStock) await restore(tx, orderId, actor, change.inspections);
  await appendActivity(tx, {
    actor,
    category: "ORDER",
    action: status,
    targetId: orderId,
    before: { status: expectedStatus, paymentStatus: payment.status },
    after: { status, paymentStatus },
    reason,
    reasonCategory: reason || status === "CANCELLED" ? status : undefined,
  });
}

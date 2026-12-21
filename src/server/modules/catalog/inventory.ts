import { and, eq, gte, sql, type SQL } from "drizzle-orm";
import { inventory, movements, type orderItems } from "../../db/schema";
import { adjustedBalance, CatalogError, found } from "./model";
import type { Tx } from "./repository";

type Movement = {
  variantId: string;
  actorId: string;
  createdAt?: Date;
  delta: number;
  reason: string;
} & (
  | { cause: "ADJUSTMENT"; expectedOnHand: number }
  | { cause: "SALE" | "REVERSAL"; orderItemId: string }
  | { cause: "RETURN"; orderItemId: string; inspectionLineId: string }
);

async function recordMovement(tx: Tx, change: Movement) {
  const { variantId, actorId, cause, reason, delta } = change;
  const target = eq(inventory.variantId, variantId);
  let onHand: number | SQL;
  if (change.cause === "ADJUSTMENT") {
    const [current] = await tx
      .select()
      .from(inventory)
      .where(target)
      .for("update");
    onHand = adjustedBalance(
      found(current).onHand,
      change.expectedOnHand,
      delta,
    );
  } else {
    onHand = sql`${inventory.onHand} + ${delta}`;
  }
  const [balance] = await tx
    .update(inventory)
    .set({ onHand })
    .where(and(target, gte(inventory.onHand, -delta)))
    .returning({ onHand: inventory.onHand });
  if (!balance)
    throw new CatalogError(
      "OUT_OF_STOCK",
      "This bottle is no longer in stock.",
    );
  const [movement] = await tx
    .insert(movements)
    .values({
      variantId,
      actorId,
      cause,
      reason,
      delta,
      orderItemId: change.cause === "ADJUSTMENT" ? null : change.orderItemId,
      inspectionLineId:
        change.cause === "RETURN" ? change.inspectionLineId : null,
      balanceAfter: balance.onHand,
      createdAt: change.createdAt,
    })
    .returning();
  return movement;
}

export function returnToStock(
  tx: Tx,
  inspectionLineId: string,
  orderItemId: string,
  variantId: string,
  actorId: string,
  delta: number,
  createdAt?: Date,
) {
  return recordMovement(tx, {
    variantId,
    actorId,
    orderItemId,
    inspectionLineId,
    createdAt,
    delta,
    cause: "RETURN",
    reason: "Resellable after inspection",
  });
}

export function adjust(
  tx: Tx,
  variantId: string,
  actorId: string,
  input: { delta: number; expectedOnHand: number; reason: string },
  createdAt?: Date,
) {
  return recordMovement(tx, {
    ...input,
    createdAt,
    variantId,
    actorId,
    cause: "ADJUSTMENT",
  });
}

export async function moveStock(
  tx: Tx,
  items: (typeof orderItems.$inferSelect)[],
  actorId: string,
  cause: "SALE" | "REVERSAL",
  createdAt?: Date,
) {
  for (const item of [...items].sort((a, b) =>
    a.variantId.localeCompare(b.variantId),
  )) {
    await recordMovement(tx, {
      variantId: item.variantId,
      orderItemId: item.id,
      actorId,
      createdAt,
      cause,
      delta: cause === "SALE" ? -item.quantity : item.quantity,
      reason: cause === "SALE" ? "Simulated purchase" : "Order cancelled",
    });
  }
}

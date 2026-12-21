import { and, desc, eq, sql } from "drizzle-orm";
import {
  returnCases as cases,
  returnEvents as events,
  returnUnits as units,
  orderItems,
} from "../../db/schema";
import { found } from "../catalog/model";
import type { Tx } from "../catalog/repository";

export type Case = typeof cases.$inferSelect;
export type Unit = typeof units.$inferSelect;
export async function clock(tx: Tx) {
  const [row] = await tx
    .select({ now: sql<string>`clock_timestamp()` })
    .from(sql`(values(1)) as instant`);
  return new Date(row.now);
}
export async function prior(tx: Tx, owner: string, key: string) {
  return (
    await tx
      .select()
      .from(cases)
      .where(and(eq(cases.customerId, owner), eq(cases.attemptKey, key)))
  )[0];
}
export async function get(tx: Tx, id: string, owner?: string) {
  return found(
    (
      await tx
        .select()
        .from(cases)
        .where(
          and(
            eq(cases.id, id),
            owner === undefined ? undefined : eq(cases.customerId, owner),
          ),
        )
    )[0],
  );
}
export async function queue(tx: Tx, page: number, pageSize: number) {
  return {
    rows: await tx
      .select()
      .from(cases)
      .orderBy(desc(cases.createdAt), cases.id)
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    total: await tx.$count(cases),
  };
}
export function forOrder(tx: Tx, id: string) {
  return tx
    .select()
    .from(cases)
    .where(eq(cases.orderId, id))
    .orderBy(desc(cases.createdAt), cases.id);
}
export function history(tx: Tx, id: string) {
  return tx
    .select()
    .from(events)
    .where(eq(events.caseId, id))
    .orderBy(events.revision);
}
export function claims(tx: Tx, orderId: string) {
  return tx
    .select({ unit: units, variantId: orderItems.variantId })
    .from(units)
    .innerJoin(orderItems, eq(orderItems.id, units.orderItemId))
    .where(eq(orderItems.orderId, orderId))
    .orderBy(orderItems.variantId, units.ordinal);
}
export async function create(
  tx: Tx,
  row: typeof cases.$inferInsert,
  selected: Unit[],
) {
  await tx.insert(cases).values(row);
  await tx.insert(units).values(selected);
}
export async function record(
  tx: Tx,
  event: typeof events.$inferInsert,
  status: Case["status"],
) {
  await tx.insert(events).values(event);
  await tx
    .update(cases)
    .set({ revision: event.revision, status })
    .where(eq(cases.id, event.caseId));
}
export async function updateUnit(
  tx: Tx,
  unit: Unit,
  change: Partial<Pick<Unit, "condition" | "authorization" | "settlement">>,
) {
  await tx
    .update(units)
    .set(change)
    .where(
      and(
        eq(units.orderItemId, unit.orderItemId),
        eq(units.ordinal, unit.ordinal),
        eq(units.caseId, unit.caseId),
      ),
    );
}

import { and, desc, eq, isNull, lte, sql } from "drizzle-orm";
import pino from "pino";
import { db } from "../../db";
import * as t from "../../db/schema";
import type { Actor } from "../../auth/policy";
import {
  analytics,
  analyticsQuery,
  customerQuery,
  customerPatch,
  userId,
} from "../../../contracts/commerce";
import { found, matches, page } from "../catalog/model";
import { can } from "../../../contracts/access";
import { requireCapability } from "../../auth/policy";
import { appendActivity } from "./activity-repository";
import { lockActor } from "./shopping-repository";
import { orderMetrics } from "./order-repository";

const log = pino({ base: undefined });
const fields = {
  id: t.user.id,
  name: t.user.name,
  email: t.user.email,
  status: t.user.status,
  createdAt: t.user.createdAt,
};
function present(row: Pick<typeof t.user.$inferSelect, keyof typeof fields>) {
  return {
    ...row,
    role: "CUSTOMER" as const,
    createdAt: row.createdAt.toISOString(),
  };
}
const target = (key: string) =>
  and(eq(t.user.role, "CUSTOMER"), eq(t.user.id, userId.parse(key)));
export async function customers(actor: Actor | null, input: unknown) {
  requireCapability(actor, "customers");
  const query = customerQuery.parse(input);
  const rows = await db
    .select(fields)
    .from(t.user)
    .where(
      and(
        eq(t.user.role, "CUSTOMER"),
        query.status ? eq(t.user.status, query.status) : undefined,
      ),
    )
    .orderBy(desc(t.user.createdAt), t.user.id);
  return page(
    rows
      .filter((r) => matches(r.email, query.q) || matches(r.name, query.q))
      .map(present),
    query,
  );
}
export async function getCustomer(actor: Actor | null, key: string) {
  requireCapability(actor, "customers");
  const [row] = await db.select(fields).from(t.user).where(target(key));
  return present(found(row));
}
export async function setCustomerStatus(
  actor: Actor | null,
  key: string,
  value: unknown,
) {
  const admin = requireCapability(actor, "customers");
  const { status, reason } = customerPatch.parse(value);
  const result = await db.transaction(async (tx) => {
    await lockActor(tx, admin);
    const [before] = await tx
      .select({ status: t.user.status })
      .from(t.user)
      .where(target(key))
      .for("update");
    found(before);
    const [row] = await tx
      .update(t.user)
      .set({ status })
      .where(target(key))
      .returning(fields);
    found(row);
    if (status !== before.status) {
      await tx.delete(t.session).where(eq(t.session.userId, key));
      await appendActivity(tx, {
        actor: admin,
        category: "CUSTOMER",
        action: "CUSTOMER_CHANGED",
        targetId: key,
        before,
        after: { status },
        reason,
        reasonCategory: reason ? "SUSPENSION" : undefined,
      });
    }
    return present(row);
  });
  log.info(
    { actorId: admin.id, targetId: key, status },
    "Customer access changed",
  );
  return result;
}
export async function salesReport(actor: Actor | null, input: unknown) {
  requireCapability(actor, "overview");
  return analytics.parse(await orderMetrics(db, analyticsQuery.parse(input)));
}

export async function dashboard(actor: Actor | null) {
  requireCapability(actor, "overview");
  return db.transaction(
    async (tx) => {
      const stats = analytics.parse(await orderMetrics(tx));
      const [inventory] = await tx
        .select({ lowStockCount: sql<number>`count(*)`.mapWith(Number) })
        .from(t.inventory)
        .innerJoin(t.variants, eq(t.inventory.variantId, t.variants.id))
        .where(
          and(
            isNull(t.variants.archivedAt),
            lte(t.inventory.onHand, t.inventory.lowStockThreshold),
          ),
        );
      return { ...stats, ...inventory };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function demoHistory(actor: Actor | null) {
  const viewer = requireCapability(actor, "overview");
  const [manifest] = await db
    .select()
    .from(t.demoManifest)
    .where(eq(t.demoManifest.namespace, "presentation"));
  if (manifest)
    return {
      anchor: manifest.anchor,
      orders: can(viewer.adminProfile, "orders") ? manifest.records.orders : [],
    };
}

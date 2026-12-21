import { and, eq, inArray, max, sql } from "drizzle-orm";
import { db } from "../../db";
import {
  adminActivity as event,
  logoutIntent,
  session,
  user,
} from "../../db/schema";
import type { Tx } from "../catalog/repository";
import type { AdminProfile } from "../../../contracts/access";
import type { Actor } from "../../auth/policy";

export async function staffRows(tx: Tx | typeof db, id?: string) {
  const rows = await tx
    .select({
      id: user.id,
      name: user.name,
      profile: user.adminProfile,
      status: user.status,
      lastLoginAt: max(event.occurredAt),
    })
    .from(user)
    .leftJoin(
      event,
      and(
        eq(event.actorId, user.id),
        eq(event.category, "AUTH"),
        eq(event.action, "LOGIN"),
      ),
    )
    .where(and(eq(user.role, "ADMIN"), id ? eq(user.id, id) : undefined))
    .groupBy(user.id)
    .orderBy(user.name, user.id);
  return rows.map((row) => ({
    ...row,
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
  }));
}

export async function lockStaff(tx: Tx, actorId: string, id: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(8170043)`);
  return tx
    .select()
    .from(user)
    .where(and(eq(user.role, "ADMIN"), inArray(user.id, [actorId, id])))
    .orderBy(user.id)
    .for("update");
}

export function activeSupers(tx: Tx) {
  return tx.$count(
    user,
    and(
      eq(user.role, "ADMIN"),
      eq(user.adminProfile, "SUPER"),
      eq(user.status, "ACTIVE"),
    ),
  );
}

export async function assign(
  tx: Tx,
  id: string,
  adminProfile: AdminProfile,
  status: Actor["status"],
) {
  await tx.update(user).set({ adminProfile, status }).where(eq(user.id, id));
  const owned = tx
    .select({ id: session.id })
    .from(session)
    .where(eq(session.userId, id));
  await tx.delete(logoutIntent).where(inArray(logoutIntent.sessionId, owned));
  await tx.delete(session).where(eq(session.userId, id));
}

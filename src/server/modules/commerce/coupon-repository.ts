import { desc, eq } from "drizzle-orm";
import type { CouponInput } from "../../../contracts/coupons";
import { db } from "../../db";
import { coupons } from "../../db/schema";
import type { Tx } from "../catalog/repository";
import { found } from "../catalog/model";

function present({
  id,
  code,
  percentOff,
  active,
  startsAt,
  endsAt,
}: typeof coupons.$inferSelect) {
  return {
    id,
    code,
    percentOff,
    active,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
  };
}

export async function list(active?: boolean) {
  const rows = await db
    .select()
    .from(coupons)
    .where(active === undefined ? undefined : eq(coupons.active, active))
    .orderBy(desc(coupons.createdAt), coupons.id);
  return rows.map(present);
}

export async function byCode(tx: Tx, code: string, lock: boolean) {
  const query = tx.select().from(coupons).where(eq(coupons.code, code));
  const [row] = await (lock ? query.for("share") : query);
  return row ?? null;
}

export async function lockCoupon(tx: Tx, key: string) {
  const [row] = await tx
    .select()
    .from(coupons)
    .where(eq(coupons.id, key))
    .for("update");
  return present(found(row));
}

export async function save(
  tx: Tx,
  { code, percentOff, active, startsAt, endsAt }: CouponInput,
  key?: string,
) {
  const fields = {
    percentOff,
    active,
    startsAt: new Date(startsAt),
    endsAt: new Date(endsAt),
  };
  const [row] = key
    ? await tx
        .update(coupons)
        .set(fields)
        .where(eq(coupons.id, key))
        .returning()
    : await tx
        .insert(coupons)
        .values({ code, ...fields })
        .onConflictDoNothing({ target: coupons.code })
        .returning();
  return row && present(row);
}

import { and, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import { media, reviews } from "../../db/schema";
import type { Tx } from "../catalog/repository";
import type { Purpose } from "../../../contracts/media";

export type MediaTarget = { reviewId: string } | { caseId: string };
export function attachments(tx: Tx, target: MediaTarget) {
  return tx
    .select({ id: media.id, mime: media.mime })
    .from(media)
    .where(
      "reviewId" in target
        ? eq(media.reviewId, target.reviewId)
        : eq(media.caseId, target.caseId),
    )
    .orderBy(media.position);
}
export function staged(
  tx: Tx,
  ownerId: string,
  ids: string[],
  purpose: Purpose,
) {
  return tx
    .select({ id: media.id, mime: media.mime })
    .from(media)
    .where(
      and(
        eq(media.ownerId, ownerId),
        inArray(media.id, ids),
        eq(media.purpose, purpose),
        isNull(media.position),
        gt(media.createdAt, sql`clock_timestamp() - interval '24 hours'`),
      ),
    )
    .orderBy(media.id)
    .for("update");
}
export function link(
  tx: Tx,
  id: string,
  target: MediaTarget,
  position: number,
) {
  return tx
    .update(media)
    .set({ ...target, position })
    .where(eq(media.id, id));
}
export function save(tx: Tx, row: typeof media.$inferInsert) {
  return tx.insert(media).values(row);
}
export async function remaining(tx: Tx, ownerId: string) {
  const [row] = await tx
    .select({ bytes: sql<number>`coalesce(sum(${media.bytes}),0)::int` })
    .from(media)
    .where(and(eq(media.ownerId, ownerId), isNull(media.position)));
  return 60 * 1024 * 1024 - row.bytes;
}
export function decoderLock(tx: Tx) {
  return tx.execute(sql`select pg_advisory_xact_lock(8170044)`);
}
export async function reclaim(tx: Tx) {
  const stale = and(
    isNull(media.position),
    lt(media.createdAt, sql`clock_timestamp() - interval '24 hours'`),
  );
  const rows = await tx
    .select({ id: media.id })
    .from(media)
    .where(stale)
    .orderBy(media.createdAt)
    .limit(100)
    .for("update", { skipLocked: true });
  if (!rows.length) return [];
  return tx
    .delete(media)
    .where(
      and(
        stale,
        inArray(
          media.id,
          rows.map((row) => row.id),
        ),
      ),
    )
    .returning({ id: media.id });
}
export async function read(tx: Tx, id: string) {
  const [row] = await tx
    .select({
      ownerId: media.ownerId,
      mime: media.mime,
      bytes: media.bytes,
      caseId: media.caseId,
      reviewId: media.reviewId,
      status: reviews.status,
      live: sql<boolean>`${media.position} is not null or ${media.createdAt} > clock_timestamp() - interval '24 hours'`,
    })
    .from(media)
    .leftJoin(reviews, eq(media.reviewId, reviews.id))
    .where(eq(media.id, id));
  return row;
}

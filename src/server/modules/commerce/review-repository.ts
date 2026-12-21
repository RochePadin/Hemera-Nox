import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Actor } from "../../auth/policy";
import { db } from "../../db";
import {
  orders,
  orderEvents,
  orderItems as i,
  variants,
  fragrances,
  helpfulVotes as votes,
  media,
  reviews as r,
} from "../../db/schema";
import type { Tx } from "../catalog/repository";
import type { Attachment } from "../../../contracts/media";
import type {
  ReviewInput,
  Decision,
  OwnReview,
} from "../../../contracts/reviews";

const publicFields = {
  id: r.id,
  fragranceId: r.fragranceId,
  rating: r.rating,
  body: r.body,
  longevity: r.longevity,
  projection: r.projection,
  scentAccuracy: r.scentAccuracy,
  createdAt: r.createdAt,
  alias: sql<string>`'Buyer ••••' || right(${r.id}::text,4)`,
  sizeMl: i.sizeMl,
  concentration: i.concentration,
  helpfulCount: sql<number>`(SELECT count(*)::int FROM ${votes} WHERE ${votes.reviewId}=${r.id})`,
  media: sql<
    Attachment[]
  >`coalesce((SELECT json_agg(json_build_object('id',${media.id},'mime',${media.mime}) ORDER BY ${media.position}) FROM ${media} WHERE ${media.reviewId}=${r.id}),'[]'::json)`,
};
const ownFields = { ...publicFields, status: r.status };
const moderatorFields = {
  customerId: r.customerId,
  moderatedAt: r.moderatedAt,
  moderatedBy: r.moderatedBy,
};
const ratingFields = {
  ratingCount: sql<number>`count(*)::int`,
  averageRating: sql<number | null>`round(avg(${r.rating}),1)::float8`,
};

export function publishedRatings(tx: Tx) {
  return tx
    .select({ fragranceId: r.fragranceId, ...ratingFields })
    .from(r)
    .where(eq(r.status, "APPROVED"))
    .groupBy(r.fragranceId);
}

export async function published(
  tx: Tx,
  fragranceId: string,
  page: number,
  pageSize: number,
  sort: string,
) {
  const approved = and(
    eq(r.fragranceId, fragranceId),
    eq(r.status, "APPROVED"),
  );
  const buckets = [1, 2, 3, 4, 5].map(
    (n) => sql`count(*) filter(where ${r.rating}=${n})::int`,
  );
  const [summary] = await tx
    .select({
      ...ratingFields,
      distribution: sql<number[]>`ARRAY[${sql.join(buckets, sql`,`)}]`,
    })
    .from(r)
    .where(approved);
  const priority =
    sort === "highest"
      ? [desc(r.rating)]
      : sort === "lowest"
        ? [r.rating]
        : sort === "helpful"
          ? [desc(publicFields.helpfulCount)]
          : [];
  const data = summary.ratingCount
    ? await tx
        .select(publicFields)
        .from(r)
        .leftJoin(i, eq(i.id, r.orderItemId))
        .where(approved)
        .orderBy(...priority, desc(r.createdAt), r.id)
        .limit(pageSize)
        .offset((page - 1) * pageSize)
    : [];
  return { summary, data };
}

export function eligibleVariants(
  tx: Tx,
  customerId: string,
  fragranceId: string,
) {
  return tx
    .selectDistinctOn([i.variantId], {
      variantId: i.variantId,
      orderItemId: i.id,
      sizeMl: i.sizeMl,
      concentration: i.concentration,
    })
    .from(orders)
    .innerJoin(i, eq(orders.id, i.orderId))
    .innerJoin(variants, eq(i.variantId, variants.id))
    .innerJoin(orderEvents, eq(orders.id, orderEvents.orderId))
    .where(
      and(
        eq(orders.customerId, customerId),
        eq(orderEvents.status, "DELIVERED"),
        eq(variants.fragranceId, fragranceId),
      ),
    )
    .orderBy(i.variantId, desc(orderEvents.createdAt), desc(i.id));
}

export async function priorReview(
  tx: Tx,
  customerId: string,
  fragranceId: string,
) {
  const [row] = await tx
    .select({ id: r.id, status: r.status })
    .from(r)
    .where(and(eq(r.customerId, customerId), eq(r.fragranceId, fragranceId)));
  return row;
}

export async function submit(
  tx: Tx,
  customerId: string,
  fragranceId: string,
  draft: ReviewInput,
  orderItemId: string,
) {
  // The runtime insert grant excludes server-owned moderation fields.
  const { rows } = await tx.execute<{ id: string }>(sql`
    insert into ${r} (customer_id,fragrance_id,rating,body,longevity,projection,scent_accuracy,order_item_id)
    values (${customerId},${fragranceId},${draft.rating},${draft.body || null},${draft.longevity ?? null},${draft.projection ?? null},${draft.scentAccuracy ?? null},${orderItemId})
    on conflict (customer_id,fragrance_id) do nothing returning id`);
  return rows[0];
}

export function history(viewer: Actor, status?: OwnReview["status"]) {
  const admin = viewer.role === "ADMIN";
  return db
    .select({
      ...ownFields,
      name: fragrances.name,
      ...(admin ? moderatorFields : {}),
    })
    .from(r)
    .leftJoin(i, eq(i.id, r.orderItemId))
    .innerJoin(fragrances, eq(r.fragranceId, fragrances.id))
    .where(
      and(
        admin ? undefined : eq(r.customerId, viewer.id),
        status && eq(r.status, status),
      ),
    )
    .orderBy(desc(r.createdAt), r.id);
}
export async function submitted(tx: Tx, id: string) {
  const [row] = await tx
    .select(ownFields)
    .from(r)
    .leftJoin(i, eq(i.id, r.orderItemId))
    .where(eq(r.id, id));
  return row;
}
export async function lockReview(tx: Tx, id: string) {
  const [row] = await tx
    .select({ customerId: r.customerId, status: r.status })
    .from(r)
    .where(eq(r.id, id))
    .for("update");
  return row;
}
export async function decide(
  tx: Tx,
  id: string,
  moderatedBy: string,
  status: Decision,
) {
  await tx
    .update(r)
    .set({ status, moderatedBy, moderatedAt: sql`clock_timestamp()` })
    .where(eq(r.id, id));
  const [row] = await tx
    .select({ ...ownFields, ...moderatorFields })
    .from(r)
    .leftJoin(i, eq(i.id, r.orderItemId))
    .where(eq(r.id, id));
  return row;
}
export function myVotes(tx: Tx, customerId: string, ids: string[]) {
  return tx
    .select({ id: votes.reviewId })
    .from(votes)
    .where(and(eq(votes.customerId, customerId), inArray(votes.reviewId, ids)));
}
export async function vote(
  tx: Tx,
  customerId: string,
  reviewId: string,
  helpful: boolean,
) {
  if (helpful) {
    const [row] = await tx
      .insert(votes)
      .values({ customerId, reviewId })
      .onConflictDoNothing()
      .returning();
    if (!row) return;
  } else
    await tx
      .delete(votes)
      .where(
        and(eq(votes.customerId, customerId), eq(votes.reviewId, reviewId)),
      );
  return tx.$count(votes, eq(votes.reviewId, reviewId));
}

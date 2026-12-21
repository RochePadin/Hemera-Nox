import { appendActivity } from "./activity-repository";
import { attachMedia } from "./media";
import { id, pageQuery } from "../../../contracts/catalog";
import {
  moderation,
  reviewInput,
  reviewQuery,
} from "../../../contracts/reviews";
import { requireCapability, type Actor } from "../../auth/policy";
import { db } from "../../db";
import { CatalogError, found, page, storefront } from "../catalog/model";
import { editCatalog, load } from "../catalog/repository";
import { required } from "./shopping";
import { lockActor } from "./shopping-repository";
import * as repo from "./review-repository";

export async function reviewAccess(
  actor: Actor | null,
  fragranceId: string,
  ids: string[],
) {
  const customer = required(actor);
  return db.transaction(async (tx) => {
    const prior = await repo.priorReview(tx, customer.id, fragranceId);
    const sizes = prior
      ? []
      : await repo.eligibleVariants(tx, customer.id, fragranceId);
    const voted = await repo.myVotes(tx, customer.id, ids);
    return {
      prior,
      sizes: sizes.map(({ variantId, sizeMl, concentration }) => ({
        variantId,
        sizeMl,
        concentration,
      })),
      voted: new Set(voted.map((v) => v.id)),
    };
  });
}

export async function submitReview(
  actor: Actor | null,
  slug: string,
  input: unknown,
) {
  const customer = required(actor);
  const draft = reviewInput.parse(input);
  return editCatalog(async (tx) => {
    await lockActor(tx, customer);
    const item = found(
      storefront(await load(tx)).products.find((p) => p.slug === slug),
    );
    const sizes = await repo.eligibleVariants(tx, customer.id, item.id);
    if (!sizes.length)
      throw new CatalogError(
        "REVIEW_INELIGIBLE",
        "You can review this fragrance after delivery.",
        422,
      );
    const size = draft.variantId
      ? sizes.find((s) => s.variantId === draft.variantId)
      : sizes.length === 1
        ? sizes[0]
        : undefined;
    if (!size)
      throw new CatalogError(
        "VALIDATION_ERROR",
        "Select a delivered size.",
        422,
      );
    const row = await repo.submit(
      tx,
      customer.id,
      item.id,
      draft,
      size.orderItemId,
    );
    if (!row)
      throw new CatalogError(
        "DUPLICATE",
        "You have already reviewed this fragrance.",
      );
    await attachMedia(tx, customer.id, draft.mediaIds ?? [], {
      reviewId: row.id,
    });
    const saved = await repo.submitted(tx, row.id);
    return { ...saved, createdAt: saved.createdAt.toISOString() };
  });
}

export async function reviewHistory(
  actor: Actor | null,
  input: unknown,
  managed = false,
) {
  const viewer = managed
    ? requireCapability(actor, "moderation")
    : required(actor);
  const query = managed
    ? reviewQuery.parse(input)
    : { ...pageQuery.parse(input), status: undefined };
  const rows = await repo.history(viewer, query.status);
  const { data, meta } = page(rows, query);
  const names = new Map(data.map((row) => [row.fragranceId, row.name]));
  return {
    names,
    meta,
    data: data.map(({ name, ...review }) => {
      void name;
      return { ...review, createdAt: review.createdAt.toISOString() };
    }),
  };
}

export async function moderateReview(
  actor: Actor | null,
  key: string,
  input: unknown,
) {
  const admin = requireCapability(actor, "moderation");
  const { status, reason } = moderation.parse(input);
  const result = await db.transaction(async (tx) => {
    await lockActor(tx, admin);
    const prior = found(await repo.lockReview(tx, id.parse(key)));
    const row = found(await repo.decide(tx, key, admin.id, status));
    await appendActivity(tx, {
      actor: admin,
      category: "MODERATION",
      action: "REVIEW_DECIDED",
      targetId: key,
      before: { status: prior.status },
      after: { status },
      reason,
      reasonCategory: status === "REJECTED" ? "REJECTED" : null,
    });
    return row;
  });
  return {
    ...result,
    createdAt: result.createdAt.toISOString(),
    moderatedAt: result.moderatedAt?.toISOString() ?? null,
  };
}

export async function setHelpful(
  actor: Actor | null,
  key: string,
  helpful: boolean,
) {
  const customer = required(actor);
  return db.transaction(async (tx) => {
    await lockActor(tx, customer);
    const review = found(await repo.lockReview(tx, id.parse(key)));
    if (review.status !== "APPROVED")
      throw new CatalogError("NOT_FOUND", "Review not found.", 404);
    if (review.customerId === customer.id)
      throw new CatalogError(
        "FORBIDDEN",
        "You cannot vote on your own review.",
        403,
      );
    const count = await repo.vote(tx, customer.id, key, helpful);
    if (count === undefined)
      throw new CatalogError("DUPLICATE", "Already marked helpful.");
    return count;
  });
}

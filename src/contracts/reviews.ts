import { z } from "zod";
import { adjustment, id, pageQuery, variant } from "./catalog";
import { attachment, mediaIds } from "./media";
import { userId } from "./commerce";

export const reviewStatuses = ["PENDING", "APPROVED", "REJECTED"] as const;
export const reviewStatus = z.enum(reviewStatuses);
const stars = z.int().min(1).max(5);
const comment = z
  .string()
  .trim()
  .max(2000)
  .refine((value) => !value.includes("\0") && value.isWellFormed());
export const reviewInput = z.strictObject({
  rating: stars,
  body: comment.optional(),
  longevity: stars.optional(),
  projection: stars.optional(),
  scentAccuracy: stars.optional(),
  variantId: id.optional(),
  mediaIds: mediaIds.optional(),
});
export const helpfulResult = z.strictObject({
  helpfulCount: z.int().nonnegative(),
});
export const reviewedSize = variant
  .pick({ sizeMl: true, concentration: true })
  .extend({ variantId: id });
export type ReviewedSize = z.infer<typeof reviewedSize>;
export const review = helpfulResult.extend({
  rating: stars,
  body: comment.nullable(),
  longevity: stars.nullable(),
  projection: stars.nullable(),
  scentAccuracy: stars.nullable(),
  sizeMl: variant.shape.sizeMl.nullable(),
  concentration: variant.shape.concentration.nullable(),
  alias: z.string().min(1),
  media: z.array(attachment).max(6),
  id,
  fragranceId: id,
  createdAt: z.iso.datetime(),
});
export const ownReview = review.extend({ status: reviewStatus });
export const managedReview = ownReview.extend({
  customerId: userId,
  moderatedBy: userId.nullable(),
  moderatedAt: z.iso.datetime().nullable(),
});
export const reviewQuery = pageQuery.extend({
  status: reviewStatus.optional(),
});
export const publicReviewQuery = pageQuery.extend({
  sort: z.enum(["newest", "highest", "lowest", "helpful"]).default("newest"),
});
export const moderation = z
  .strictObject({
    status: reviewStatus.exclude(["PENDING"]),
    reason: adjustment.shape.reason
      .refine((s) => !s.includes("\0") && s.isWellFormed())
      .optional(),
  })
  .refine((v) => v.status !== "REJECTED" || !!v.reason, { path: ["reason"] });

export type ReviewInput = z.infer<typeof reviewInput>;
export type Review = z.infer<typeof review>;
export type OwnReview = z.infer<typeof ownReview>;
export type Decision = z.infer<typeof moderation>["status"];

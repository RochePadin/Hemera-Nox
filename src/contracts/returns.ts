import { z } from "zod";
import { id, text } from "./catalog";
import { quantity } from "./commerce";
import { attachment, mediaIds } from "./media";
const count = z.int().nonnegative();
const lines = <S extends z.ZodType<{ variantId: string }>>(shape: S) =>
  z
    .array(shape)
    .min(1)
    .refine(
      (rows) => new Set(rows.map((r) => r.variantId)).size === rows.length,
    );
const reason = z
  .string()
  .trim()
  .min(1)
  .max(240)
  .refine((value) => value.isWellFormed() && !value.includes("\0"));
const item = z.strictObject({ variantId: id, quantity });
export const returnInput = z.strictObject({
  lines: lines(item),
  reason,
  explanation: text.refine(
    (value) => value.isWellFormed() && !value.includes("\0"),
  ),
  mediaIds: mediaIds.max(5).optional(),
});
const expectedRevision = z.int().positive();
const inspection = z.strictObject({
  variantId: id,
  resellable: count,
  damaged: count,
  missing: count,
});
export const buyerAction = z.discriminatedUnion("action", [
  z.strictObject({
    expectedRevision,
    action: z.literal("SHIP"),
    trackingRef: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9-]{1,64}$/),
  }),
  z.strictObject({ expectedRevision, action: z.literal("APPEAL"), reason }),
]);
export const staffAction = z.discriminatedUnion("action", [
  z.strictObject({ expectedRevision, action: z.enum(["APPROVE", "RECEIVE"]) }),
  z.strictObject({
    expectedRevision,
    action: z.enum(["REJECT", "UPHOLD", "OVERTURN", "REFUND"]),
    reason,
  }),
  z.strictObject({
    expectedRevision,
    action: z.literal("INSPECT"),
    lines: lines(inspection),
    reason: reason.optional(),
  }),
]);
export const returnStatuses = [
  "SUBMITTED",
  "APPROVED",
  "REJECTED",
  "APPEALED",
  "SHIPPED",
  "RECEIVED",
  "INSPECTED",
  "CLOSED",
] as const;
export const returnActions = [
  "SUBMIT",
  "APPROVE",
  "REJECT",
  "APPEAL",
  "UPHOLD",
  "OVERTURN",
  "SHIP",
  "RECEIVE",
  "INSPECT",
  "REFUND",
] as const;
export const returnView = z.strictObject({
  id,
  orderId: id,
  revision: expectedRevision,
  status: z.enum(returnStatuses),
  reason,
  explanation: text,
  media: z.array(attachment),
  appealBy: z.iso.datetime().nullable(),
  canAppeal: z.boolean(),
  canResolve: z.boolean(),
  lines: z.array(
    item.extend({
      resellable: count,
      damaged: count,
      missing: count,
      credited: count,
      authorized: count,
    }),
  ),
  events: z.array(
    z.strictObject({
      action: z.enum(returnActions),
      createdAt: z.iso.datetime(),
      reason: reason.nullable(),
      trackingRef: z.string().nullable(),
      amount: count.nullable(),
      quantity: count.nullable(),
    }),
  ),
});
export type ReturnView = z.infer<typeof returnView>;
export type ReturnInput = z.infer<typeof returnInput>;
export type ReturnAction =
  z.infer<typeof staffAction> | z.infer<typeof buyerAction>;

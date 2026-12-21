import { z } from "zod";
import { id, searchQuery, adjustment } from "./catalog";
import { customerStatus, userId } from "./commerce";

export const adminProfile = z.enum(["SUPER", "OPERATIONS", "CATALOG"]);
export type AdminProfile = z.infer<typeof adminProfile>;
const common = ["overview", "inventory", "ownActivity"] as const;
const operations = ["customers", "orders", "moderation", "inspection"] as const;
const catalog = ["catalog", "coupons"] as const;
const capabilities = {
  SUPER: [
    ...common,
    ...catalog,
    ...operations,
    "access",
    "appeals",
    "allActivity",
  ],
  OPERATIONS: [...common, ...operations, "initialDecision"],
  CATALOG: [...common, ...catalog],
} as const;
export type Capability = (typeof capabilities)[AdminProfile][number];
export function can(profile: unknown, capability: Capability) {
  const parsed = adminProfile.safeParse(profile);
  return (
    parsed.success &&
    capabilities[parsed.data].some((item) => item === capability)
  );
}

export const staff = z.strictObject({
  id: userId,
  name: z.string(),
  profile: adminProfile.nullable(),
  status: customerStatus,
  lastLoginAt: z.iso.datetime().nullable(),
});
export type Staff = z.infer<typeof staff>;
export const staffPatch = z
  .strictObject({
    expectedProfile: adminProfile.nullable(),
    expectedStatus: customerStatus,
    profile: adminProfile,
    status: customerStatus,
    reason: adjustment.shape.reason.optional(),
  })
  .refine((v) => v.status !== "SUSPENDED" || !!v.reason, {
    path: ["reason"],
    message: "Enter a reason for suspension.",
  });
const code = z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/);
export const category = z.enum([
  "MODERATION",
  "CATALOG",
  "ORDER",
  "RETURN",
  "INSPECTION",
  "REFUND",
  "DISPUTE",
  "INVENTORY",
  "COUPON",
  "CUSTOMER",
  "ACCESS",
  "AUTH",
]);
export const details = z
  .strictObject({
    status: code,
    paymentStatus: code,
    profile: adminProfile.nullable(),
    quantity: z.int(),
    amount: z.int(),
    stock: z.int(),
    delta: z.int(),
    resellable: z.int(),
    damaged: z.int(),
    price: z.int(),
    active: z.boolean(),
    percentOff: z.int(),
    threshold: z.int(),
    archived: z.boolean(),
  })
  .partial();
export const activityView = z.strictObject({
  id,
  actorId: userId,
  name: z.string(),
  profile: adminProfile,
  category,
  action: code,
  targetId: userId,
  occurredAt: z.iso.datetime(),
  source: z.enum(["DEMO", "OPERATOR"]),
  before: details.nullable(),
  after: details.nullable(),
  reasonCategory: code.nullable(),
});
export type ActivityView = z.infer<typeof activityView>;
const filters = searchQuery.extend({
  actorId: userId.optional(),
  category: category.optional(),
  action: code.optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});
const ordered = ({ from, to }: { from?: string; to?: string }) =>
  !from || !to || from <= to;
export const activityQuery = filters.refine(ordered);
export const exportQuery = filters
  .omit({ page: true, pageSize: true })
  .refine(ordered);

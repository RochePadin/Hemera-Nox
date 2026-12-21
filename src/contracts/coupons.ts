import { z } from "zod";
import { boolParam, id, pageQuery } from "./catalog";

export const couponCode = z
  .string()
  .regex(/^[A-Z0-9]{3,32}$/, "Use 3–32 letters or digits.");
export const quoteInput = z.strictObject({ couponCode: couponCode.optional() });
export const couponQuery = pageQuery.extend({ active: boolParam.optional() });

const time = z.iso
  .datetime()
  .refine((value) => !value.startsWith("0000") && !/\.\d{4}/.test(value));
const fields = z.strictObject({
  code: couponCode,
  percentOff: z.int().min(1).max(100),
  startsAt: time,
  endsAt: time,
  active: z.boolean(),
});
export const couponInput = fields.refine(
  (value) => Date.parse(value.startsAt) < Date.parse(value.endsAt),
  { path: ["endsAt"], message: "End time must be after the start." },
);
export const coupon = couponInput.safeExtend({ id });
export const couponPatch = fields
  .omit({ code: true })
  .partial()
  .refine((value) => Object.keys(value).length > 0);
export type CouponInput = z.infer<typeof couponInput>;
export type Coupon = z.infer<typeof coupon>;

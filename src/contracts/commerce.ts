import { z } from "zod";
import { pageQuery, searchQuery, id, variant } from "./catalog";
import { customerProfile } from "./identity";
import { couponCode } from "./coupons";

const name = z.string().trim().min(1).max(100);
const money = z.int().nonnegative();
export const quantity = z.int().min(1).max(10);
export const cartInput = z.strictObject({ quantity });
export const cart = z.strictObject({
  lines: z.array(
    variant.extend({
      name,
      fragranceId: id,
      variantId: id,
      quantity,
      state: z.enum(["READY", "INSUFFICIENT", "UNAVAILABLE"]),
    }),
  ),
  subtotal: money,
});
export const merge = z.strictObject({ cart, reducedVariantIds: z.array(id) });
export const address = z.strictObject({
  recipient: name,
  mobile: z
    .string()
    .trim()
    .regex(/^\+639[0-9]{9}$/, "Use +639 followed by nine digits."),
  street: z.string().trim().min(1).max(180),
  barangay: name,
  city: name,
  province: name,
  postalCode: z.string().regex(/^[0-9]{4}$/, "Use four digits."),
  country: z.literal("PH"),
});
export const orderStatuses = [
  "PAYMENT_FAILED",
  "PAID",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
  "CONFIRMED",
  "DELIVERY_FAILED",
  "RETURNED",
] as const;
export const paymentStatuses = [
  "PAID",
  "FAILED",
  "REFUNDED",
  "UNPAID",
  "VOIDED",
  "PARTIALLY_REFUNDED",
] as const;
export const paymentMethods = [
  "COD",
  "GCASH",
  "MAYA",
  "MARIBANK",
  "UNIONBANK",
  "BDO",
  "BPI",
] as const;
const method = z.enum(paymentMethods);
export type PaymentMethod = z.infer<typeof method>;
export const paymentLabels: Record<PaymentMethod, string> = {
  COD: "Cash on delivery",
  GCASH: "GCash",
  MAYA: "Maya (formerly PayMaya)",
  MARIBANK: "MariBank",
  UNIONBANK: "UnionBank",
  BDO: "BDO",
  BPI: "BPI",
};
const status = z.enum(orderStatuses);
export const allowed: Record<OrderStatus, OrderStatus[]> = {
  PAID: ["PROCESSING", "CANCELLED"],
  CONFIRMED: ["PROCESSING", "CANCELLED"],
  PROCESSING: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED", "DELIVERY_FAILED"],
  DELIVERY_FAILED: ["RETURNED"],
  RETURNED: [],
  DELIVERED: [],
  CANCELLED: [],
  PAYMENT_FAILED: [],
};
const line = z.strictObject({
  variantId: id,
  quantity,
  unitPrice: variant.shape.unitPrice,
});
const totals = z.strictObject({
  currency: z.literal("PHP"),
  subtotal: money,
  shipping: money,
  discount: money,
  total: money,
});
export const quote = totals.extend({
  couponCode: couponCode.nullable(),
  lines: z
    .array(line)
    .min(1)
    .refine(
      (rows) => new Set(rows.map((r) => r.variantId)).size === rows.length,
    ),
});
export const place = z
  .strictObject({
    address,
    expected: quote.extend({ couponCode: couponCode.nullable().default(null) }),
    simulation: z.enum(["APPROVE", "DECLINE"]),
    method: method.optional(),
  })
  .refine((input) => input.method !== "COD" || input.simulation === "APPROVE", {
    path: ["simulation"],
    message: "Cash on delivery only supports confirmation.",
  });
const item = line.extend({
  id,
  brandName: name,
  fragranceName: name,
  ...variant.shape,
  lineTotal: money,
});
const time = z.iso.datetime();
const payment = z.strictObject({
  provider: z.literal("SIMULATED"),
  status: z.enum(paymentStatuses),
  method: method.nullable(),
  reference: id,
  createdAt: time,
  collectedAt: time.nullable(),
  amount: money,
  refundedAt: time.nullable(),
});
const tracking = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9-]{1,64}$/);
const event = z.strictObject({
  sequence: z.int().positive(),
  status,
  createdAt: time,
  trackingRef: tracking.nullable(),
});
export const summary = totals.extend({
  id,
  createdAt: time,
  status,
  trackingRef: tracking.nullable(),
  payment,
});
export const order = summary.extend({
  refunds: z.array(
    z.strictObject({ reference: id, amount: money, createdAt: time }),
  ),
  couponCode: couponCode.nullable(),
  address,
  items: z.array(item).min(1),
  events: z.array(event).min(1),
});
export const transition = z
  .strictObject({
    expectedStatus: status,
    status,
    trackingRef: tracking.optional(),
    reason: z.string().trim().min(1).max(500).optional(),
    inspections: z
      .array(
        z.strictObject({
          orderItemId: id,
          resellable: z.int().min(0).max(10),
          damaged: z.int().min(0).max(10),
        }),
      )
      .min(1)
      .optional(),
  })
  .refine(
    (input) =>
      (input.status === "RETURNED") === (input.inspections !== undefined),
    {
      path: ["inspections"],
      message: "Inspect every line on warehouse receipt only.",
    },
  )
  .refine(
    (input) =>
      input.status === "RETURNED" || input.status === "DELIVERY_FAILED"
        ? !!input.reason
        : input.status === "CANCELLED" || !input.reason,
    {
      path: ["reason"],
      message:
        "Explain a failed delivery or warehouse receipt. Cancellation reasons are optional for legacy requests.",
    },
  )
  .refine(
    (input) =>
      (input.status === "SHIPPED") === (input.trackingRef !== undefined),
    { path: ["trackingRef"], message: "Only shipments require tracking." },
  );
export const userId = customerProfile.shape.id;
export const managedSummary = summary.extend({ customerId: userId });
export const managedOrder = order.extend({ customerId: userId });
export const orderQuery = pageQuery.extend({ status: status.optional() });
export const adminOrderQuery = orderQuery.extend({
  customerId: userId.optional(),
});
export const customerStatus = z.enum(["ACTIVE", "SUSPENDED"]);
export const customer = customerProfile.extend({
  status: customerStatus,
  createdAt: time,
});
export const customerQuery = searchQuery.extend({
  status: customerStatus.optional(),
});
export const customerPatch = z
  .strictObject({
    status: customerStatus,
    reason: z.string().trim().min(1).max(240).optional(),
  })
  .refine((v) => v.status !== "SUSPENDED" || !!v.reason, {
    path: ["reason"],
    message: "Enter a reason for suspension.",
  });
const reportTime = time.refine(
  (value) =>
    !value.startsWith("0000") && /:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value),
);
export const analyticsQuery = z
  .strictObject({ from: reportTime, to: reportTime })
  .refine(
    ({ from, to }) => {
      const span = Date.parse(to) - Date.parse(from);
      return span > 0 && span <= 366 * 86400000;
    },
    { path: ["to"], message: "Choose a positive interval of up to 366 days." },
  );
export const analytics = z.strictObject({
  currency: z.literal("PHP"),
  paidRevenue: money,
  orderCount: money,
  paidCount: money,
});
export const dashboard = analytics.extend({
  lowStockCount: money,
});
export type Cart = z.infer<typeof cart>;
export type Address = z.infer<typeof address>;
export type Quote = z.infer<typeof quote>;
export type Place = z.infer<typeof place>;
export type OrderStatus = z.infer<typeof status>;
export type Order = z.infer<typeof order>;
export type Summary = z.infer<typeof summary>;
export type Transition = z.infer<typeof transition>;
export type Customer = z.infer<typeof customer>;

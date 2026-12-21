import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./identity";
import { reviewStatuses } from "../../contracts/reviews";
import { variants, fragrances, inventory, concentration } from "./catalog";
import {
  orderStatuses,
  paymentMethods,
  paymentStatuses,
  type Address,
} from "../../contracts/commerce";

const id = () => uuid("id").defaultRandom().primaryKey();
const created = () =>
  timestamp("created_at", { withTimezone: true }).defaultNow().notNull();
const customer = () =>
  text("customer_id")
    .notNull()
    .references(() => user.id);
const variant = () =>
  uuid("variant_id")
    .notNull()
    .references(() => variants.id);
const money = (name: string) => bigint(name, { mode: "number" }).notNull();
export const carts = pgTable(
  "carts",
  {
    id: id(),
    userId: text("user_id")
      .unique()
      .references(() => user.id),
    guestDigest: text("guest_digest").unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
  },
  (t) => [
    check(
      "one_cart_owner",
      sql`(${t.userId} IS NOT NULL AND ${t.guestDigest} IS NULL AND ${t.expiresAt} IS NULL) OR (${t.userId} IS NULL AND ${t.guestDigest} IS NOT NULL AND ${t.expiresAt} IS NOT NULL)`,
    ),
    index("cart_expiry").on(t.expiresAt),
  ],
);
export const cartItems = pgTable(
  "cart_items",
  {
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    variantId: variant(),
    quantity: integer("quantity").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.cartId, t.variantId] }),
    check("cart_quantity", sql`${t.quantity} BETWEEN 1 AND 10`),
    index("cart_variant").on(t.variantId),
  ],
);
export const wishlist = pgTable(
  "wishlist_items",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    fragranceId: uuid("fragrance_id")
      .notNull()
      .references(() => fragrances.id),
    createdAt: created(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.fragranceId] }),
    index("saved_order").on(t.userId, t.createdAt, t.fragranceId),
    index("saved_fragrance").on(t.fragranceId),
  ],
);

export const orderStatus = pgEnum("order_status", orderStatuses);
export const moderationStatus = pgEnum("review_status", reviewStatuses);
export const reviews = pgTable(
  "reviews",
  {
    id: id(),
    customerId: customer(),
    fragranceId: uuid("fragrance_id")
      .notNull()
      .references(() => fragrances.id),
    rating: integer("rating").notNull(),
    body: text("body"),
    longevity: integer("longevity"),
    projection: integer("projection"),
    scentAccuracy: integer("scent_accuracy"),
    orderItemId: uuid("order_item_id").references(() => orderItems.id),
    status: moderationStatus("status").notNull().default("PENDING"),
    moderatedBy: text("moderated_by").references(() => user.id),
    moderatedAt: timestamp("moderated_at", { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [
    unique("one_fragrance_review").on(t.customerId, t.fragranceId),
    check("review_rating", sql`${t.rating} BETWEEN 1 AND 5`),
    check(
      "review_feedback",
      sql`${t.longevity} BETWEEN 1 AND 5 AND ${t.projection} BETWEEN 1 AND 5 AND ${t.scentAccuracy} BETWEEN 1 AND 5`,
    ),
    index("review_receipt").on(t.orderItemId),
    check("review_body", sql`length(btrim(${t.body})) BETWEEN 1 AND 2000`),
    check(
      "review_moderation",
      sql`(${t.status} = 'PENDING') = (${t.moderatedBy} IS NULL) AND (${t.moderatedBy} IS NULL) = (${t.moderatedAt} IS NULL)`,
    ),
    index("fragrance_reviews").on(t.fragranceId, t.status, t.createdAt, t.id),
    index("review_queue").on(t.status, t.createdAt, t.id),
  ],
);
export const helpfulVotes = pgTable(
  "helpful_votes",
  {
    customerId: customer(),
    reviewId: uuid("review_id")
      .notNull()
      .references(() => reviews.id),
  },
  (t) => [
    primaryKey({ columns: [t.reviewId, t.customerId] }),
    index("customer_votes").on(t.customerId),
  ],
);
export const coupons = pgTable(
  "coupons",
  {
    id: id(),
    code: text("code").notNull().unique(),
    percentOff: integer("percent_off").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    active: boolean("active").notNull(),
    createdAt: created(),
  },
  (t) => [
    check("coupon_code_format", sql`${t.code} ~ '^[A-Z0-9]{3,32}$'`),
    check("coupon_percentage", sql`${t.percentOff} BETWEEN 1 AND 100`),
    check("coupon_window", sql`${t.startsAt} < ${t.endsAt}`),
  ],
);
export const paymentStatus = pgEnum("payment_status", paymentStatuses);
export const paymentMethod = pgEnum("payment_method", paymentMethods);
export const orders = pgTable(
  "orders",
  {
    id: id(),
    customerId: customer(),
    attemptKey: uuid("attempt_key").notNull(),
    requestHash: text("request_hash").notNull(),
    status: orderStatus("status").notNull(),
    currency: text("currency").$type<"PHP">().notNull().default("PHP"),
    subtotal: money("subtotal"),
    discount: money("discount"),
    couponId: uuid("coupon_id").references(() => coupons.id),
    couponCode: text("coupon_code"),
    shipping: money("shipping"),
    total: money("total"),
    address: jsonb("shipping_address").$type<Address>().notNull(),
    trackingRef: text("tracking_ref"),
    createdAt: created(),
  },
  (t) => [
    unique("customer_attempt").on(t.customerId, t.attemptKey),
    index("order_coupon").on(t.couponId),
    check(
      "order_coupon_snapshot",
      sql`(${t.couponId} IS NULL AND ${t.couponCode} IS NULL AND ${t.discount}=0) OR (${t.couponId} IS NOT NULL AND ${t.couponCode} IS NOT NULL)`,
    ),
    index("customer_orders").on(t.customerId, t.createdAt, t.id),
    index("fulfillment_queue").on(t.status, t.createdAt, t.id),
    check(
      "order_totals",
      sql`${t.currency}='PHP' AND ${t.subtotal} >= ${t.discount} AND ${t.discount} >= 0 AND ${t.shipping} >= 0 AND ${t.total} = ${t.subtotal} - ${t.discount} + ${t.shipping}`,
    ),
    check(
      "order_tracking",
      sql`(${t.status}::text IN ('SHIPPED','DELIVERED','DELIVERY_FAILED','RETURNED')) = (${t.trackingRef} IS NOT NULL)`,
    ),
  ],
);
const orderId = () =>
  uuid("order_id")
    .notNull()
    .references(() => orders.id);
export const orderItems = pgTable(
  "order_items",
  {
    id: id(),
    orderId: orderId(),
    variantId: variant(),
    sku: text("sku").notNull(),
    brandName: text("brand_name").notNull(),
    fragranceName: text("fragrance_name").notNull(),
    concentration: concentration("concentration").notNull(),
    sizeMl: integer("size_ml").notNull(),
    unitPrice: integer("unit_price").notNull(),
    quantity: integer("quantity").notNull(),
    lineTotal: money("line_total"),
  },
  (t) => [
    unique("purchased_variant").on(t.orderId, t.variantId),
    index("variant_sales").on(t.variantId),
    check(
      "snapshot_total",
      sql`${t.quantity} BETWEEN 1 AND 10 AND ${t.unitPrice}>0 AND ${t.lineTotal}=${t.quantity} * ${t.unitPrice}`,
    ),
  ],
);
export const payments = pgTable(
  "payments",
  {
    id: id(),
    orderId: orderId().unique(),
    status: paymentStatus("status").notNull(),
    method: paymentMethod("method"),
    createdAt: created(),
    collectedAt: timestamp("collected_at", { withTimezone: true }),
    provider: text("provider")
      .$type<"SIMULATED">()
      .notNull()
      .default("SIMULATED"),
    amount: money("amount"),
    refundedAt: timestamp("refunded_at", { withTimezone: true }),
  },
  (t) => [
    check(
      "payment_collection",
      sql`(${t.status}::text IN ('PAID','PARTIALLY_REFUNDED','REFUNDED')) = (${t.collectedAt} IS NOT NULL) AND (${t.status}::text NOT IN ('UNPAID','VOIDED') OR ${t.method} IS NOT DISTINCT FROM 'COD') AND (${t.method} IS DISTINCT FROM 'COD' OR ${t.status}::text <> 'FAILED')`,
    ),
    check(
      "simulated_payment",
      sql`${t.provider}='SIMULATED' AND ${t.amount}>=0 AND (${t.status}='REFUNDED')=(${t.refundedAt} IS NOT NULL)`,
    ),
  ],
);
export const refunds = pgTable(
  "refunds",
  {
    id: id(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id),
    sourceId: text("source_id").notNull().unique(),
    actorId: text("actor_id").references(() => user.id),
    reason: text("reason").notNull(),
    amount: money("amount"),
    createdAt: created(),
  },
  (t) => [
    index("refund_payment").on(t.paymentId),
    index("refund_actor").on(t.actorId),
    check(
      "refund_valid",
      sql`${t.amount}>0 AND length(btrim(${t.reason})) BETWEEN 1 AND 500 AND (${t.actorId} IS NOT NULL OR ${t.sourceId}='legacy:' || ${t.paymentId})`,
    ),
  ],
);
export const inspectionLines = pgTable(
  "inspection_lines",
  {
    id: id(),
    orderItemId: uuid("order_item_id")
      .notNull()
      .references(() => orderItems.id),
    resellable: integer("resellable").notNull(),
    damaged: integer("damaged").notNull(),
  },
  (t) => [
    index("inspection_item").on(t.orderItemId),
    check(
      "inspection_counts",
      sql`${t.resellable} >= 0 AND ${t.damaged} >= 0 AND ${t.resellable} + ${t.damaged} <= 10`,
    ),
  ],
);
export const orderEvents = pgTable(
  "order_events",
  {
    id: id(),
    orderId: orderId(),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    sequence: integer("sequence").notNull(),
    status: orderStatus("status").notNull(),
    trackingRef: text("tracking_ref"),
    createdAt: created(),
  },
  (t) => [
    unique("event_position").on(t.orderId, t.sequence),
    check("positive_sequence", sql`${t.sequence}>0`),
    index("event_actor").on(t.actorId),
  ],
);
export const movements = pgTable(
  "stock_movements",
  {
    id: id(),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => inventory.variantId),
    delta: integer("delta").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    cause: text("cause")
      .$type<"ADJUSTMENT" | "SALE" | "REVERSAL" | "RETURN">()
      .notNull()
      .default("ADJUSTMENT"),
    reason: text("reason").notNull(),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    createdAt: created(),
    orderItemId: uuid("order_item_id").references(() => orderItems.id),
    inspectionLineId: uuid("inspection_line_id")
      .unique()
      .references(() => inspectionLines.id),
  },
  (t) => [
    uniqueIndex("one_movement_per_cause")
      .on(t.orderItemId, t.cause)
      .where(sql`${t.cause} IN ('SALE','REVERSAL')`),
    check(
      "movement_cause",
      sql`(${t.cause}='RETURN')=(${t.inspectionLineId} IS NOT NULL) AND ((${t.cause}='ADJUSTMENT' AND ${t.orderItemId} IS NULL) OR (${t.orderItemId} IS NOT NULL AND ((${t.cause}='SALE' AND ${t.delta}<0) OR (${t.cause} IN ('REVERSAL','RETURN') AND ${t.delta}>0))))`,
    ),
    check("movement_valid", sql`${t.delta} <> 0 AND ${t.balanceAfter} >= 0`),
    index("variant_history").on(t.variantId, t.createdAt, t.id),
  ],
);

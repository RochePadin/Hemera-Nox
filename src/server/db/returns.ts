import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  unique,
  index,
  primaryKey,
  bigint,
  check,
} from "drizzle-orm/pg-core";
import { returnStatuses, returnActions } from "../../contracts/returns";
import { user } from "./identity";
import { orders, orderItems } from "./commerce";
const created = () =>
  timestamp("created_at", { withTimezone: true }).defaultNow().notNull();
export const returnCases = pgTable(
  "return_case",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    customerId: text("customer_id")
      .notNull()
      .references(() => user.id),
    attemptKey: uuid("attempt_key").notNull(),
    requestHash: text("request_hash").notNull(),
    status: text("status", { enum: returnStatuses })
      .notNull()
      .default("SUBMITTED"),
    revision: integer("revision").notNull().default(1),
    reason: text("reason").notNull(),
    explanation: text("explanation").notNull(),
    createdAt: created(),
  },
  (t) => [
    unique("buyer_return_key").on(t.customerId, t.attemptKey),
    index("cases_by_order").on(t.orderId),
    index("return_queue").on(t.createdAt, t.id),
    check(
      "return_progress",
      sql`${t.revision}>0 AND ${t.status} IN ('SUBMITTED','APPROVED','REJECTED','APPEALED','SHIPPED','RECEIVED','INSPECTED','CLOSED')`,
    ),
  ],
);
const caseId = () =>
  uuid("case_id")
    .notNull()
    .references(() => returnCases.id);
export const returnEvents = pgTable(
  "return_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    caseId: caseId(),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    revision: integer("revision").notNull(),
    action: text("action", { enum: returnActions }).notNull(),
    reason: text("reason"),
    trackingRef: text("tracking_ref"),
    amount: bigint("amount", { mode: "number" }),
    quantity: integer("quantity"),
    createdAt: created(),
  },
  (t) => [
    unique("case_revision").on(t.caseId, t.revision),
    check("nonnegative_credit", sql`${t.amount}>=0`),
  ],
);
export const returnUnits = pgTable(
  "return_units",
  {
    caseId: caseId(),
    orderItemId: uuid("order_item_id")
      .notNull()
      .references(() => orderItems.id),
    ordinal: integer("ordinal").notNull(),
    condition: text("condition", { enum: ["RESALE", "DAMAGED", "MISSING"] }),
    authorization: uuid("authorization").references(() => returnEvents.id),
    settlement: uuid("settlement").references(() => returnEvents.id),
  },
  (t) => [
    primaryKey({ columns: [t.orderItemId, t.ordinal] }),
    index("units_by_case").on(t.caseId),
    check(
      "unit_bounds",
      sql`${t.ordinal} BETWEEN 1 AND 10 AND (${t.settlement} IS NULL OR ${t.authorization} IS NOT NULL) AND ${t.condition} IN ('RESALE','DAMAGED','MISSING')`,
    ),
  ],
);

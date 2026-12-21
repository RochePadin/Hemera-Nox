import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { adminProfile, session, user } from "./identity";
import type { ActivityView } from "../../contracts/access";

export const adminActivity = pgTable(
  "admin_activity",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    profile: adminProfile("profile").notNull(),
    category: text("category").$type<ActivityView["category"]>().notNull(),
    action: text("action").notNull(),
    targetId: text("target_id").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    source: text("source")
      .$type<ActivityView["source"]>()
      .default("OPERATOR")
      .notNull(),
    before: jsonb("before").$type<ActivityView["before"]>(),
    after: jsonb("after").$type<ActivityView["after"]>(),
    reasonCategory: text("reason_category"),
  },
  (t) => [
    index("activity_actor_time").on(
      t.actorId,
      t.occurredAt.desc(),
      t.id.desc(),
    ),
    index("activity_category_time").on(
      t.category,
      t.occurredAt.desc(),
      t.id.desc(),
    ),
  ],
);

export const activityReason = pgTable("activity_reason", {
  eventId: uuid("event_id")
    .primaryKey()
    .references(() => adminActivity.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
});

export const logoutIntent = pgTable("logout_intent", {
  sessionId: text("session_id")
    .primaryKey()
    .references(() => session.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

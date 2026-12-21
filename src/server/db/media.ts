import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { Attachment, Purpose } from "../../contracts/media";
import { reviews } from "./commerce";
import { user } from "./identity";
import { returnCases } from "./returns";

export const media = pgTable(
  "media",
  {
    id: uuid("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id),
    purpose: text("purpose").$type<Purpose>().notNull(),
    mime: text("mime").$type<Attachment["mime"]>().notNull(),
    bytes: integer("bytes").notNull(),
    durationMs: integer("duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    reviewId: uuid("review_id").references(() => reviews.id),
    caseId: uuid("case_id").references(() => returnCases.id),
    position: integer("position"),
  },
  (t) => [
    check(
      "media_type",
      sql`(${t.mime}='image/jpeg' AND ${t.durationMs} IS NULL AND ${t.bytes} BETWEEN 1 AND 5242880) OR (${t.mime}='video/webm' AND ${t.purpose}='REVIEW' AND ${t.durationMs} IS NOT NULL AND ${t.durationMs} BETWEEN 1 AND 15000 AND ${t.bytes} BETWEEN 1 AND 26214400)`,
    ),
    check(
      "media_target",
      sql`((${t.purpose}='REVIEW' AND ${t.caseId} IS NULL) OR (${t.purpose}='RETURN' AND ${t.reviewId} IS NULL)) AND (${t.position} IS NULL)=(${t.caseId} IS NULL AND ${t.reviewId} IS NULL) AND ${t.position} BETWEEN 0 AND 5`,
    ),
    unique("review_attachment").on(t.reviewId, t.position),
    unique("return_attachment").on(t.caseId, t.position),
    index("owner_uploads").on(t.ownerId, t.createdAt),
    index("media_expiry")
      .on(t.createdAt)
      .where(sql`${t.position} IS NULL`),
  ],
);

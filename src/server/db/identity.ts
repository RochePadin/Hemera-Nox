import { sql } from "drizzle-orm";
import {
  check,
  boolean,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";

export const role = pgEnum("user_role", ["CUSTOMER", "ADMIN"]);
export const status = pgEnum("user_status", ["ACTIVE", "SUSPENDED"]);
export const adminProfile = pgEnum("admin_profile", [
  "SUPER",
  "OPERATIONS",
  "CATALOG",
]);
const time = (name: string) => timestamp(name, { withTimezone: true });
const timestamps = () => ({
  createdAt: time("created_at").defaultNow().notNull(),
  updatedAt: time("updated_at")
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").default(false).notNull(),
    image: text("image"),
    adminProfile: adminProfile("admin_profile"),
    role: role("role").default("CUSTOMER").notNull(),
    status: status("status").default("ACTIVE").notNull(),
    ...timestamps(),
  },
  (table) => [
    check(
      "admin_profile_only",
      sql`${table.role} = 'ADMIN' OR ${table.adminProfile} IS NULL`,
    ),
    index("user_role_status_idx").on(table.role, table.status, table.id),
  ],
);

const userId = () =>
  text("user_id")
    .references(() => user.id, { onDelete: "cascade" })
    .notNull();

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    token: text("token").notNull().unique(),
    expiresAt: time("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    ...timestamps(),
  },
  (table) => [
    index("session_user_idx").on(table.userId),
    index("session_expiry_idx").on(table.expiresAt),
  ],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: time("access_token_expires_at"),
    refreshTokenExpiresAt: time("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    ...timestamps(),
  },
  (table) => [
    unique("provider_identity").on(table.providerId, table.accountId),
    index("account_user_idx").on(table.userId),
  ],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: time("expires_at").notNull(),
    ...timestamps(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

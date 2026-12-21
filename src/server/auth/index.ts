import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { and, eq, lte, sql } from "drizzle-orm";
import { can } from "../../contracts/access";
import pino from "pino";
import { db } from "../db";
import * as schema from "../db/schema";

const log = pino({ base: undefined }, process.stdout);

export function getIdentity(id: string) {
  return db.query.user.findFirst({ where: eq(schema.user.id, id) });
}

function configure() {
  const secret = process.env.BETTER_AUTH_SECRET;
  const baseURL = process.env.BETTER_AUTH_URL;
  const database = URL.parse(process.env.DATABASE_URL ?? "");
  const testServer =
    baseURL === "http://localhost:3100" &&
    process.env.DATABASE_URL === process.env.TEST_DATABASE_URL &&
    database?.pathname === "/hemera_nox_test" &&
    ["localhost", "127.0.0.1"].includes(database.hostname) &&
    !database.search;
  if (
    !process.env.DATABASE_URL ||
    !secret ||
    secret.length < 32 ||
    (baseURL !== "http://localhost:3000" && !testServer)
  ) {
    throw new Error(
      "Check the local database, origin and authentication secret.",
    );
  }
  return betterAuth({
    secret,
    baseURL,
    trustedOrigins: [baseURL],
    // Adapter errors can include SQL parameters and raw session tokens.
    logger: {
      log(level) {
        log[level]({ code: level === "error" ? "AUTH_ERROR" : "AUTH_WARNING" });
      },
    },
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 15,
      maxPasswordLength: 128,
    },
    user: {
      additionalFields: {
        adminProfile: {
          type: "string",
          required: false,
          input: false,
          returned: false,
        },
        role: { type: "string", input: false, defaultValue: "CUSTOMER" },
        status: { type: "string", input: false, defaultValue: "ACTIVE" },
      },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const actor = await getIdentity(session.userId);
            if (
              actor?.status !== "ACTIVE" ||
              (actor.role === "ADMIN" && !can(actor.adminProfile, "overview"))
            )
              return false as const;
          },
        },
      },
    },
    advanced: {
      useSecureCookies: false,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", path: "/" },
      ipAddress: { ipAddressHeaders: ["x-hn-local-source"] },
    },
    session: {
      expiresIn: 604800,
      updateAge: 86400,
      cookieCache: { enabled: false },
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 120,
      storage: "memory",
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 5 },
      },
    },
  });
}

let instance: ReturnType<typeof configure> | undefined;
export function auth() {
  return (instance ??= configure());
}

export async function signOut(headers: Headers, send: () => Promise<Response>) {
  const current = await auth().api.getSession({ headers });
  if (!current) return send();
  const sessionId = current.session.id;
  const { logoutIntent, session, user } = schema;
  const owned = eq(logoutIntent.sessionId, sessionId);
  const claim = await db.transaction(async (tx) => {
    const [active] = await tx
      .select({ id: session.id })
      .from(user)
      .innerJoin(session, eq(user.id, session.userId))
      .where(eq(session.id, sessionId))
      .for("share");
    if (!active) return;
    // Match the trigger's expiry and retain a millisecond-precise cleanup key.
    await tx
      .delete(logoutIntent)
      .where(
        and(
          owned,
          lte(
            logoutIntent.createdAt,
            sql`clock_timestamp() - interval '1 minute'`,
          ),
        ),
      );
    const [inserted] = await tx
      .insert(logoutIntent)
      .values({
        sessionId,
        createdAt: sql`date_trunc('milliseconds', clock_timestamp())`,
      })
      .onConflictDoNothing()
      .returning({ createdAt: logoutIntent.createdAt });
    return inserted;
  });
  if (!claim)
    return Response.json({ message: "Sign-out unavailable." }, { status: 409 });
  let response;
  let remaining;
  try {
    response = await send();
  } finally {
    remaining = await db
      .delete(logoutIntent)
      .where(and(owned, eq(logoutIntent.createdAt, claim.createdAt)))
      .returning({ id: logoutIntent.sessionId });
  }
  if (remaining.length && response.ok)
    return Response.json({ message: "Unable to sign out." }, { status: 500 });
  return response;
}

export async function currentActor(headers: Headers) {
  const session = await auth().api.getSession({ headers });
  if (!session) return null;
  return (await getIdentity(session.user.id)) ?? null;
}

import { and, eq, inArray, sql } from "drizzle-orm";
import { shoppers } from "./demo-stories";
import { auth } from "../src/server/auth";
import * as t from "../src/server/db/schema";
import { load, type Tx } from "../src/server/modules/catalog/repository";
import { appendActivity } from "../src/server/modules/commerce/activity-repository";
import { orderMetrics } from "../src/server/modules/commerce/order-repository";
import { demoCatalog, insertCatalog } from "./demo-catalog";
import { insertOrders } from "./demo-orders";
import { fixtureId, prepareMedia, type DemoConfig } from "./demo-prepare";

export async function prepareDemo(config: DemoConfig) {
  const { namespace, accounts } = config;
  const media = await prepareMedia(config);
  const { password } = await auth().$context;
  const users = [];
  for (const [i, entry] of accounts.entries()) {
    users.push({
      id: fixtureId(namespace, "user" + i),
      email: entry.email,
      hash: await password.hash(entry.password),
    });
  }
  return { namespace, users, media, scents: demoCatalog(namespace) };
}
export type PreparedDemo = Awaited<ReturnType<typeof prepareDemo>>;
const counts = {
  active: 30,
  suspended: 5,
  admins: 2,
  scents: 6,
  orders: 100,
  approved: 75,
  pending: 10,
  rejected: 5,
  enabled: 5,
  paused: 3,
};
export type DemoCounts = typeof counts;

export async function populateDemo(
  tx: Tx,
  baseTime: Date,
  prepared: PreparedDemo,
): Promise<DemoCounts> {
  const { namespace, scents } = prepared;
  const test = namespace !== "presentation";
  const database = test ? "hemera_nox_test" : "hemera_nox";
  const role = test ? "hn_test" : "hn_migration";
  const configured = new URL(
    (test ? process.env.DATABASE_URL : process.env.MIGRATION_DATABASE_URL) ??
      "",
  );
  if (
    configured.host !== "127.0.0.1:55432" ||
    configured.pathname !== "/" + database ||
    configured.username !== role ||
    configured.search ||
    configured.hash ||
    (test &&
      (!process.env.VITEST ||
        process.env.DATABASE_URL !== process.env.TEST_DATABASE_URL ||
        !namespace.startsWith("test-")))
  )
    throw Error("Invalid demo database");
  const { rows } = await tx.execute(
    sql`select current_database()=${database} and current_user=${role} and inet_server_addr()='127.0.0.1'::inet and inet_server_port()=55432 as ready`,
  );
  if (rows[0].ready !== true) throw Error("Incorrect demo connection");
  // Share the lock with catalog edits and the ordinary seed.
  await tx.execute(sql`select pg_advisory_xact_lock(8170042)`);
  const [prior] = await tx
    .select()
    .from(t.demoManifest)
    .where(eq(t.demoManifest.namespace, namespace));
  if (prior) {
    if (
      prior.anchor.getTime() !== baseTime.getTime() ||
      !prepared.media.every((m) => prior.records.media.includes(m.id))
    )
      throw Error("Different demo configuration");
    return counts;
  }
  const [superAdmin] = await tx
    .select({ id: t.user.id })
    .from(t.user)
    .where(
      and(
        eq(t.user.role, "ADMIN"),
        eq(t.user.status, "ACTIVE"),
        eq(t.user.adminProfile, "SUPER"),
        test
          ? undefined
          : eq(t.user.email, process.env.SEED_ADMIN_EMAIL?.toLowerCase() ?? ""),
      ),
    )
    .for("share");
  const current = await load(tx);
  if (
    !superAdmin ||
    !current.brands.some((b) => b.kind === "HOUSE" && b.slug === "hemera-nox")
  )
    throw Error("Seed the trusted baseline first");
  const day = 86400000;
  const ago = (days: number) => new Date(baseTime.getTime() - days * day);
  const createdAt = ago(35);
  const offers = [
    "DAWN10",
    "IRIS15",
    "MOON20",
    "COVE25",
    "PALM5",
    "SILK10",
    "STAR15",
    "HALO30",
  ].map((code, i) => ({
    id: fixtureId(namespace, code),
    code,
    percentOff: Number(code.replace(/^\D+/, "")),
    createdAt,
    active: i < 5,
    startsAt: i === 3 ? ago(-3) : ago(34),
    endsAt: i === 4 ? ago(1) : ago(-30),
  }));
  if (
    (await tx.$count(
      t.user,
      inArray(
        t.user.email,
        prepared.users.map((u) => u.email),
      ),
    )) ||
    (await tx.$count(
      t.coupons,
      inArray(
        t.coupons.code,
        offers.map((o) => o.code),
      ),
    )) ||
    scents.some(
      (s) =>
        current.fragrances.some(
          (f) => f.slug === s.details.slug || f.id === s.id,
        ) ||
        s.variants.some((v) =>
          current.variants.some(
            (other) => other.sku === v.sku || other.id === v.id,
          ),
        ),
    )
  )
    throw Error("Demo collision");
  const before = await orderMetrics(tx);
  const baseline = new Map(
    current.inventory.map((s) => [s.variantId, s.onHand]),
  );
  const users = await tx
    .insert(t.user)
    .values(
      prepared.users.map(({ id, email }, i) => ({
        id,
        email,
        name:
          i === 0
            ? "Demo Operations"
            : i === 1
              ? "Demo Catalog"
              : shoppers[i - 2],
        role: i < 2 ? ("ADMIN" as const) : ("CUSTOMER" as const),
        adminProfile:
          i === 0
            ? ("OPERATIONS" as const)
            : i === 1
              ? ("CATALOG" as const)
              : null,
        createdAt,
        updatedAt: createdAt,
      })),
    )
    .returning();
  await tx.insert(t.account).values(
    prepared.users.map(({ id, hash }) => ({
      id: fixtureId(namespace, "account" + id),
      userId: id,
      accountId: id,
      providerId: "credential",
      password: hash,
      createdAt,
      updatedAt: createdAt,
    })),
  );
  const coupons = await tx.insert(t.coupons).values(offers).returning();
  const products = await insertCatalog(tx, namespace, current, scents);
  for (const offer of offers)
    await appendActivity(tx, {
      actor: users[1],
      category: "COUPON",
      action: "COUPON_CREATED",
      targetId: offer.id,
      source: "DEMO",
      occurredAt: createdAt,
      after: { active: offer.active, percentOff: offer.percentOff },
    });
  for (const scent of scents)
    await appendActivity(tx, {
      actor: users[1],
      category: "CATALOG",
      action: "FRAGRANCES_CREATED",
      targetId: scent.id,
      source: "DEMO",
      occurredAt: createdAt,
      after: { status: "PUBLISHED" },
    });
  const { orders, reviews, cases, revenue, paid } = await insertOrders(
    tx,
    prepared,
    baseTime,
    users,
    products,
    coupons,
    baseline,
  );
  for (const buyer of users.slice(-5)) {
    await tx
      .update(t.user)
      .set({ status: "SUSPENDED", updatedAt: baseTime })
      .where(eq(t.user.id, buyer.id));
    await appendActivity(tx, {
      actor: users[0],
      category: "CUSTOMER",
      action: "CUSTOMER_CHANGED",
      targetId: buyer.id,
      source: "DEMO",
      occurredAt: baseTime,
      reasonCategory: "SUSPENSION",
      reason: "Demo access review",
      after: { status: "SUSPENDED" },
    });
  }
  const records = {
    users: users.map((u) => u.id),
    orders,
    reviews,
    cases,
    scents: scents.map((s) => s.id),
    variants: scents.flatMap((s) => s.variants.map((v) => v.id)),
    coupons: offers.map((o) => o.id),
    media: prepared.media.map((m) => m.id),
  };
  const after = await orderMetrics(tx);
  const balances = await tx.select().from(t.inventory);
  if (
    after.paidRevenue - before.paidRevenue !== revenue ||
    after.paidCount - before.paidCount !== paid ||
    after.orderCount - before.orderCount !== orders.length ||
    balances.some((s) => s.onHand !== (baseline.get(s.variantId) ?? 12))
  )
    throw Error("Demo totals do not reconcile");
  const buyers = inArray(t.user.id, records.users);
  const owned = inArray(t.reviews.id, reviews);
  const codes = inArray(t.coupons.id, records.coupons);
  const actual = {
    active: await tx.$count(
      t.user,
      and(buyers, eq(t.user.role, "CUSTOMER"), eq(t.user.status, "ACTIVE")),
    ),
    suspended: await tx.$count(
      t.user,
      and(buyers, eq(t.user.status, "SUSPENDED")),
    ),
    admins: await tx.$count(t.user, and(buyers, eq(t.user.role, "ADMIN"))),
    scents: await tx.$count(
      t.fragrances,
      inArray(t.fragrances.id, records.scents),
    ),
    orders: await tx.$count(t.orders, inArray(t.orders.id, orders)),
    approved: await tx.$count(
      t.reviews,
      and(owned, eq(t.reviews.status, "APPROVED")),
    ),
    pending: await tx.$count(
      t.reviews,
      and(owned, eq(t.reviews.status, "PENDING")),
    ),
    rejected: await tx.$count(
      t.reviews,
      and(owned, eq(t.reviews.status, "REJECTED")),
    ),
    enabled: await tx.$count(t.coupons, and(codes, eq(t.coupons.active, true))),
    paused: await tx.$count(t.coupons, and(codes, eq(t.coupons.active, false))),
  };
  if (JSON.stringify(counts) !== JSON.stringify(actual))
    throw Error("Incorrect demo counts");
  await tx
    .insert(t.demoManifest)
    .values({ namespace, anchor: baseTime, records });
  return actual;
}

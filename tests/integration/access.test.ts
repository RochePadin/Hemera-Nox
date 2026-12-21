import { afterAll, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { auth, signOut } from "../../src/server/auth";
import { POST } from "../../src/app/api/auth/[...all]/route";
import { assignSeedProfile } from "../../scripts/seed-admin";
import { commerceFixture } from "../commerce-fixture";
import { db, pool } from "../../src/server/db";
import * as t from "../../src/server/db/schema";
import {
  changeStaff,
  listStaff,
  ownStaff,
} from "../../src/server/modules/commerce/access";
import {
  activity,
  exportActivity,
} from "../../src/server/modules/commerce/activity";
import * as audit from "../../src/server/modules/commerce/activity-repository";
import { appendActivity } from "../../src/server/modules/commerce/activity-repository";
import { writeCatalog } from "../../src/server/modules/catalog/writes";
import {
  manageStore,
  stockOverview,
} from "../../src/server/modules/catalog/service";
import { listOrders } from "../../src/server/modules/commerce/orders";
import {
  dashboard,
  setCustomerStatus,
} from "../../src/server/modules/commerce/admin";

afterAll(() => pool.end());
const demote = {
  expectedStatus: "ACTIVE",
  expectedProfile: "SUPER",
  profile: "CATALOG",
  status: "ACTIVE",
};

it("restricts staff and keeps an active Super Admin", async () => {
  const f = await commerceFixture();
  const active = and(
    eq(t.user.role, "ADMIN"),
    eq(t.user.status, "ACTIVE"),
    eq(t.user.adminProfile, "SUPER"),
  );
  expect(
    await db.$count(t.user, active),
    "Isolated test requires an empty active Super baseline",
  ).toBe(0);
  try {
    const a = await f.user("ADMIN"),
      b = await f.user("ADMIN");
    const results = await Promise.allSettled([
      changeStaff(a, a.id, demote),
      changeStaff(b, b.id, demote),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.$count(t.user, active)).toBe(1);
  } finally {
    await f.cleanup();
  }
});

it("restricts staff, catalog writes and stale actors", async () => {
  const f = await commerceFixture();
  try {
    const admin = await f.user("ADMIN"),
      other = await f.user("ADMIN"),
      buyer = await f.user();
    await f.catalog(admin);
    await expect(changeStaff(admin, buyer.id, demote)).rejects.toMatchObject({
      status: 404,
    });
    await changeStaff(admin, other.id, demote);
    await expect(changeStaff(admin, other.id, demote)).rejects.toMatchObject({
      status: 409,
    });
    await expect(
      writeCatalog(other, "PATCH", "inventory", f.variantId, undefined, {
        lowStockThreshold: 4,
      }),
    ).rejects.toMatchObject({ status: 403 });
    const catalog = { ...other, adminProfile: "CATALOG" as const };
    await dashboard(catalog);
    await expect(listOrders(catalog, {}, true)).rejects.toMatchObject({
      status: 403,
    });
    await expect(listStaff(catalog, {})).rejects.toMatchObject({ status: 403 });
    await changeStaff(admin, other.id, {
      ...demote,
      expectedProfile: "CATALOG",
      profile: "OPERATIONS",
    });
    const operator = { ...other, adminProfile: "OPERATIONS" as const };
    expect(() => manageStore(operator)).toThrow();
    expect((await stockOverview(operator)).inventory).toContainEqual(
      expect.objectContaining({ variantId: f.variantId }),
    );
    await writeCatalog(operator, "PATCH", "inventory", f.variantId, undefined, {
      lowStockThreshold: 4,
    });
    await expect(
      writeCatalog(operator, "PATCH", "variants", f.variantId, undefined, {
        archived: true,
      }),
    ).rejects.toMatchObject({ status: 403 });
  } finally {
    await f.cleanup();
  }
});

it("limits activity exports to the viewer", async () => {
  const f = await commerceFixture();
  try {
    const admin = await f.user("ADMIN"),
      other = await f.user("ADMIN"),
      buyer = await f.user();
    const [viewer] = await db
      .update(t.user)
      .set({ name: "=SUM(1,1)", adminProfile: "OPERATIONS" })
      .where(eq(t.user.id, other.id))
      .returning();
    const reason = "private explanation";
    const failure = vi
      .spyOn(audit, "appendActivity")
      .mockRejectedValueOnce(new Error("Activity write failed"));
    try {
      await expect(
        setCustomerStatus(viewer, buyer.id, { status: "SUSPENDED", reason }),
      ).rejects.toThrow("Activity write failed");
    } finally {
      failure.mockRestore();
    }
    expect(
      (await db.query.user.findFirst({ where: eq(t.user.id, buyer.id) }))
        ?.status,
    ).toBe("ACTIVE");
    await expect(
      setCustomerStatus(viewer, buyer.id, { status: "SUSPENDED" }),
    ).rejects.toThrow();
    expect((await activity(viewer, {})).data).toHaveLength(0);
    await setCustomerStatus(viewer, buyer.id, { status: "SUSPENDED", reason });
    const event = {
      actorId: viewer.id,
      profile: "OPERATIONS" as const,
      category: "AUTH" as const,
      action: "LOGIN",
      targetId: viewer.id,
    };
    await db.insert(t.adminActivity).values(
      ["2026-02-01T15:59:59Z", "2026-02-01T16:00:00Z"].map((time) => ({
        ...event,
        occurredAt: new Date(time),
      })),
    );
    expect(
      (
        await activity(viewer, {
          from: "2026-02-02",
          to: "2026-02-02",
          category: "AUTH",
        })
      ).meta.total,
    ).toBe(1);
    await db.transaction((tx) =>
      appendActivity(tx, {
        actor: admin,
        category: "AUTH",
        action: "LOGIN",
        targetId: admin.id,
      }),
    );
    expect((await activity(viewer, { actorId: admin.id })).data).toEqual([]);
    const csv = await exportActivity(viewer, {});
    expect(csv).toContain("'=SUM");
    expect(csv).not.toContain(reason);
    expect(csv).not.toContain(admin.id);
    expect((await activity(admin, { actorId: viewer.id })).meta.total).toBe(3);
    await expect(
      db.transaction(async (tx) => {
        await appendActivity(tx, {
          actor: viewer,
          category: "AUTH",
          action: "LOGOUT",
          targetId: viewer.id,
        });
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect((await activity(viewer, { action: "LOGOUT" })).data).toHaveLength(0);
    await changeStaff(admin, viewer.id, {
      ...demote,
      expectedProfile: "OPERATIONS",
    });
    await expect(exportActivity(viewer, {})).rejects.toMatchObject({
      status: 403,
    });
  } finally {
    await f.cleanup();
  }
});

it("records successful admin login and explicit logout after stale intent retry separately from revocation", async () => {
  const f = await commerceFixture();
  try {
    const supervisor = await f.user("ADMIN");
    const email = f.email(),
      password = crypto.randomUUID();
    const signup = await auth().api.signUpEmail({
      body: { email, password, name: "Access test" },
    });
    const [admin] = await db
      .update(t.user)
      .set({ role: "ADMIN", adminProfile: "OPERATIONS" })
      .where(eq(t.user.id, signup.user.id))
      .returning();
    expect((await ownStaff(admin)).lastLoginAt).toBeNull();
    const login = async () => {
      const { headers } = await auth().api.signInEmail({
        body: { email, password },
        returnHeaders: true,
      });
      return new Headers({
        cookie: headers
          .getSetCookie()
          .map((c) => c.split(";")[0])
          .join("; "),
        origin: "http://localhost:3000",
        "content-type": "application/json",
      });
    };
    const first = await login();
    expect((await ownStaff(admin)).lastLoginAt).toBeTruthy();
    const current = await auth().api.getSession({ headers: first });
    if (!current) throw Error("Expected an active session");
    const sessionId = current.session.id;
    const intent = eq(t.logoutIntent.sessionId, sessionId);
    await db.insert(t.logoutIntent).values({ sessionId });
    const duplicate = vi.fn(async () => new Response());
    expect((await signOut(first, duplicate)).status).toBe(409);
    expect(duplicate).not.toHaveBeenCalled();
    expect(await db.$count(t.logoutIntent, intent)).toBe(1);
    await db
      .update(t.logoutIntent)
      .set({ createdAt: new Date(Date.now() - 120000) })
      .where(intent);
    const response = await POST(
      new Request("http://localhost:3000/api/auth/sign-out", {
        method: "POST",
        headers: first,
        body: "{}",
      }),
    );
    expect(response.ok).toBe(true);
    expect(await db.$count(t.logoutIntent, intent)).toBe(0);
    const second = await login();
    const failed = await signOut(
      second,
      async () => new Response(null, { status: 500 }),
    );
    expect(failed.status).toBe(500);
    await changeStaff(supervisor, admin.id, {
      ...demote,
      expectedProfile: "OPERATIONS",
    });
    const entries = await activity(supervisor, {
      actorId: admin.id,
      category: "AUTH",
    });
    expect(entries.data.filter((row) => row.action === "LOGOUT")).toHaveLength(
      1,
    );
    expect(entries.data.filter((row) => row.action === "LOGIN")).toHaveLength(
      2,
    );
    expect(await auth().api.getSession({ headers: second })).toBeNull();
  } finally {
    await f.cleanup();
  }
}, 20000);

it("verifies a legacy seed credential before provisioning and revokes prior sessions", async () => {
  const f = await commerceFixture();
  try {
    const email = f.email(),
      password = crypto.randomUUID();
    const {
      user: { id },
    } = await auth().api.signUpEmail({
      body: { name: "Seed identity", email, password },
    });
    await expect(assignSeedProfile(id, email, password)).rejects.toThrow();
    await db.update(t.user).set({ role: "ADMIN" }).where(eq(t.user.id, id));
    const [existing] = await db
      .select({ id: t.session.id })
      .from(t.session)
      .where(eq(t.session.userId, id));
    await db.insert(t.logoutIntent).values({ sessionId: existing.id });
    await expect(
      assignSeedProfile(id, email, crypto.randomUUID()),
    ).rejects.toThrow();
    expect(
      (await db.query.user.findFirst({ where: eq(t.user.id, id) }))
        ?.adminProfile,
    ).toBeNull();
    await assignSeedProfile(id, email, password);
    expect(
      (await db.query.user.findFirst({ where: eq(t.user.id, id) }))
        ?.adminProfile,
    ).toBe("SUPER");
    expect(await db.$count(t.session, eq(t.session.userId, id))).toBe(0);
    expect(
      await db.$count(
        t.logoutIntent,
        eq(t.logoutIntent.sessionId, existing.id),
      ),
    ).toBe(0);
    expect(
      await db.$count(t.adminActivity, eq(t.adminActivity.actorId, id)),
    ).toBe(0);
    await db
      .update(t.user)
      .set({ adminProfile: "CATALOG" })
      .where(eq(t.user.id, id));
    await expect(assignSeedProfile(id, email, password)).rejects.toThrow();
    expect(
      (await db.query.user.findFirst({ where: eq(t.user.id, id) }))
        ?.adminProfile,
    ).toBe("CATALOG");
  } finally {
    await f.cleanup();
  }
}, 20000);

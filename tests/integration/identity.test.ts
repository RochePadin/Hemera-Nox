import { afterAll, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { GET as getSession, POST } from "../../src/app/api/auth/[...all]/route";
import { GET } from "../../src/app/api/v1/me/route";
import { db, pool } from "../../src/server/db";
import { session as sessions, user } from "../../src/server/db/schema";
import { auth } from "../../src/server/auth";

const origin = "http://localhost:3000";

afterAll(async () => pool.end());

it("keeps query parameters and nested exceptions out of auth logs", async () => {
  const { logger } = await auth().$context;
  const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  try {
    logger.error(
      "synthetic-private-query",
      new Error("synthetic-private-value"),
    );
    const lines = output.mock.calls.map(([line]) => String(line)).join("");
    expect(lines).toContain("AUTH_ERROR");
    expect(lines).not.toContain("synthetic-private");
  } finally {
    output.mockRestore();
  }
});

it("rejects forged roles, then enforces live status and revocation", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  expect(["127.0.0.1", "localhost"]).toContain(url.hostname);
  expect(url.pathname).toBe("/hemera_nox_test");
  expect(url.search).toBe("");
  expect(
    (await pool.query("SELECT current_database() AS name")).rows[0].name,
  ).toBe("hemera_nox_test");

  const email = crypto.randomUUID() + "@example.test";
  const body = { email, name: "Test", password: crypto.randomUUID() };
  function post(
    action: string,
    payload: unknown,
    cookie = "",
    source = origin,
  ) {
    return POST(
      new Request(origin + "/api/auth/" + action, {
        method: "POST",
        headers: { "content-type": "application/json", origin: source, cookie },
        body: JSON.stringify(payload),
      }),
    );
  }
  const me = (cookie = "") =>
    GET(new Request(origin + "/api/v1/me", { headers: { cookie } }));
  async function session(cookie = "") {
    const request = new Request(origin + "/api/auth/get-session", {
      headers: { cookie },
    });
    // Next.js wraps route requests in a proxy that forwards property reads.
    const response = await getSession(
      new Proxy(request, { get: (target, key) => Reflect.get(target, key) }),
    );
    expect(response.status).toBe(200);
    return response.json();
  }
  try {
    expect(await session()).toBeNull();
    expect((await me()).status).toBe(401);
    expect(
      (await post("sign-up/email", body, "", "https://example.test")).status,
    ).toBe(403);
    expect(
      (await post("sign-up/email", { ...body, role: "ADMIN" })).status,
    ).toBe(422);
    expect(
      (await post("sign-up/email", { ...body, adminProfile: "SUPER" })).status,
    ).toBe(422);
    const response = await post("sign-up/email", body);
    expect(response.ok).toBe(true);
    const cookie = response.headers
      .getSetCookie()
      .map((h) => h.split(";")[0])
      .join("; ");
    expect(cookie).toBeTruthy();
    const identity = await session(cookie);
    expect(identity.user.email).toBe(email);
    const login = await post("sign-in/email", {
      email,
      password: body.password,
    });
    const expiring = login.headers
      .getSetCookie()
      .map((h) => h.split(";")[0])
      .join("; ");
    const active = await session(expiring);
    expect(active.session.id).not.toBe(identity.session.id);
    await db
      .update(sessions)
      .set({ expiresAt: new Date(0) })
      .where(eq(sessions.id, active.session.id));
    expect((await me(expiring)).status).toBe(401);
    const result = await me(cookie);
    expect(result.status).toBe(200);
    expect(result.headers.get("Cache-Control")).toContain("no-store");
    expect(await result.json()).toEqual({
      data: { id: expect.any(String), role: "CUSTOMER", email, name: "Test" },
    });
    expect(
      (await post("update-user", { name: "Test", role: "ADMIN" }, cookie))
        .status,
    ).toBe(422);
    await db.update(user).set({ role: "ADMIN" }).where(eq(user.email, email));
    expect((await me(cookie)).status).toBe(403);
    await db
      .update(user)
      .set({ role: "CUSTOMER", status: "SUSPENDED" })
      .where(eq(user.email, email));
    expect((await me(cookie)).status).toBe(403);
    expect((await post("update-user", { name: "Other" }, cookie)).status).toBe(
      403,
    );
    expect((await post("sign-out", {}, cookie)).ok).toBe(true);
    expect(await session(cookie)).toBeNull();
    expect((await me(cookie)).status).toBe(401);
    const suspended = await post("sign-in/email", {
      email,
      password: body.password,
    });
    expect(suspended.status).toBeGreaterThanOrEqual(400);
    expect(suspended.status).toBeLessThan(500);
    expect(suspended.headers.getSetCookie()).toHaveLength(0);
  } finally {
    await db.delete(user).where(eq(user.email, email));
  }
}, 20000);

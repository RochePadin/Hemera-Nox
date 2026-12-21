import { test as base, type Page, type Request } from "@playwright/test";
import { parseSetCookieHeader } from "better-auth/cookies";
import { auth } from "../../src/server/auth";
import { commerceFixture } from "../commerce-fixture";
import { eq } from "drizzle-orm";
import { db, pool } from "../../src/server/db";
import * as t from "../../src/server/db/schema";

// Set up real sessions without spending the browser signup tests' request budget.
export async function register(
  page: Page,
  baseURL: string | undefined,
  email: string,
  role: "ADMIN" | "CUSTOMER",
  password: string = crypto.randomUUID(),
) {
  if (!baseURL) throw new Error("Missing browser test URL");
  const { headers, response } = await auth().api.signUpEmail({
    body: {
      email,
      password,
      name: role === "ADMIN" ? "Operator" : "Buyer",
    },
    returnHeaders: true,
  });
  const cookies = parseSetCookieHeader(headers.get("set-cookie") ?? "");
  await page.context().addCookies(
    Array.from(cookies, ([name, cookie]) => ({
      name,
      value: encodeURIComponent(cookie.value),
      url: baseURL,
      httpOnly: cookie.httponly,
      sameSite: "Lax" as const,
    })),
  );
  const [actor] = await db
    .update(t.user)
    .set({ role, adminProfile: role === "ADMIN" ? "SUPER" : null })
    .where(eq(t.user.id, response.user.id))
    .returning();
  return actor;
}

type Shop = Awaited<ReturnType<typeof commerceFixture>> & {
  admin: Page;
  operator: Awaited<ReturnType<typeof register>>;
};

export const test = base.extend<{ shop: Shop }, { database: void }>({
  database: [
    async ({}, runWorker) => {
      try {
        await runWorker();
      } finally {
        await pool.end();
      }
    },
    { scope: "worker", auto: true },
  ],
  shop: async ({ browser, context, baseURL }, runTest) => {
    const fixture = await commerceFixture();
    const admin = await browser.newPage({ baseURL });
    const writes: Promise<void>[] = [];
    const trackGuest = (request: Request) => {
      if (
        request.method() !== "PUT" ||
        !request.url().startsWith(baseURL + "/api/v1/cart/items/")
      )
        return;
      // Teardown can start while the first cart write is still in flight.
      writes.push(
        request
          .response()
          .then((response) => response?.headerValue("set-cookie"))
          .then(
            (header) => {
              if (header)
                fixture.trackGuest(
                  parseSetCookieHeader(header).get("hn_cart")?.value,
                );
            },
            () => {
              /* A closed response can still leave its cookie in the browser. */
            },
          ),
      );
    };
    context.on("request", trackGuest);
    try {
      const operator = await register(admin, baseURL, fixture.email(), "ADMIN");
      await runTest({ ...fixture, admin, operator });
    } finally {
      try {
        await Promise.all(writes);
        context.off("request", trackGuest);
        const guest = (await context.cookies(baseURL)).find(
          (cookie) => cookie.name === "hn_cart",
        );
        fixture.trackGuest(guest?.value);
      } finally {
        await admin.close().finally(fixture.cleanup);
      }
    }
  },
});

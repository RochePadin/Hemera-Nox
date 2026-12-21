import { readFileSync } from "node:fs";
import { validate } from "@scalar/openapi-parser";
import { expect, it } from "vitest";
import { GET } from "../app/api/v1/openapi.json/route";
import { operations } from "./catalog-api";

const contract = readFileSync("docs/API-Documentation.md", "utf8");

it("requires a bounded UTC interval and returns one private sales report", async () => {
  const route = operations.find((op) => op.path === "/admin/analytics");
  expect(route).toMatchObject({ method: "GET", access: "admin", status: 200 });
  const from = "2024-01-01T00:00:00Z";
  const to = "2025-01-01T00:00:00Z";
  expect(route?.query.parse({ from, to })).toEqual({ from, to });
  for (const input of [
    { from },
    { to },
    { from, to: from },
    { from: to, to: from },
    { from, to: "2025-01-01T00:00:00.001Z" },
    { from, to: "2024-02-30T00:00:00Z" },
    { from, to: "2024-04-01T00:00:00+08:00" },
    { from, to: "2024-04-01T00:00:00.0001Z" },
    { from, to, page: "1" },
  ])
    expect(route?.query.safeParse(input).success).toBe(false);
  const { paths } = await GET().json();
  const report = paths["/admin/analytics"].get;
  for (const name of ["from", "to"])
    expect(report.parameters).toContainEqual(
      expect.objectContaining({
        name,
        in: "query",
        required: true,
        schema: expect.objectContaining({ format: "date-time" }),
      }),
    );
  expect(
    paths["/fragrances"].get.parameters.some(
      (param: { required?: boolean }) => param.required,
    ),
  ).toBe(false);
  const example = report.responses[200].content["application/json"].example;
  expect(route?.response?.parse(example)).toEqual({
    data: { currency: "PHP", paidRevenue: 303000, orderCount: 3, paidCount: 1 },
  });
});

it("restricts coupon management and validates codes, windows and percentages", () => {
  const routes = operations.filter((op) =>
    op.path.startsWith("/admin/coupons"),
  );
  expect(routes.map((op) => [op.method, op.access])).toEqual([
    ["GET", "admin"],
    ["POST", "admin"],
    ["PATCH", "admin"],
  ]);
  const [list, create, change] = routes;
  const valid = {
    code: "NOX25",
    active: true,
    percentOff: 25,
    startsAt: "2026-01-01T00:00:00Z",
    endsAt: "2027-01-01T00:00:00Z",
  };
  expect(list.query.parse({ active: "false" })).toMatchObject({
    active: false,
  });
  expect(list.query.safeParse({ active: "1" }).success).toBe(false);
  expect(create.body?.parse(valid)).toEqual(valid);
  for (const patch of [
    { code: "xx" },
    { code: "LOW-10" },
    { code: "night" },
    { code: "A".repeat(33) },
    { percentOff: 0 },
    { percentOff: 101 },
    { percentOff: 1.5 },
    { endsAt: valid.startsAt },
    { active: "false" },
    { id: "forged" },
  ])
    expect(create.body?.safeParse({ ...valid, ...patch }).success).toBe(false);
  for (const patch of [{}, { code: "NEW" }, { percentOff: 0 }])
    expect(change.body?.safeParse(patch).success).toBe(false);
  const body = operations.find((op) => op.path === "/checkout/quote")?.body;
  expect(body?.parse({})).toEqual({});
  expect(body?.parse({ couponCode: valid.code })).toEqual({
    couponCode: valid.code,
  });
  for (const input of [
    { couponCode: [valid.code] },
    { couponCode: null },
    { discount: 5 },
  ])
    expect(body?.safeParse(input).success).toBe(false);
});

it("separates review readers, authors and moderators and rejects forged fields", () => {
  const routes = operations.filter((op) => op.path.includes("/reviews"));
  expect(routes.map((op) => [op.method, op.path, op.access])).toEqual(
    expect.arrayContaining([
      ["GET", "/fragrances/{slug}/reviews", "public"],
      ["POST", "/fragrances/{slug}/reviews", "customer"],
      ["GET", "/me/reviews", "customer"],
      ["GET", "/admin/reviews", "admin"],
      ["PATCH", "/admin/reviews/{id}", "admin"],
    ]),
  );
  expect(operations.find((op) => op.path === "/media/{id}")?.access).toBe(
    "public",
  );
  expect(operations.find((op) => op.path === "/media")?.access).toBe(
    "customer",
  );
  const submit = routes.find((op) => op.method === "POST")?.body;
  expect(submit?.safeParse({ rating: 4, body: " " }).success).toBe(true);
  expect(submit?.safeParse({ rating: 5 }).success).toBe(true);
  const draft = { rating: 5, body: "  Bright citrus. " };
  expect(submit?.parse(draft)).toEqual({ rating: 5, body: "Bright citrus." });
  for (const invalid of [
    { rating: 0 },
    { rating: 6 },
    { rating: 1.5 },
    { rating: "5" },
    { longevity: 6 },
    { body: "x".repeat(2001) },
    { body: "a\0b" },
    { customerId: "other" },
    { status: "APPROVED" },
  ])
    expect(submit?.safeParse({ ...draft, ...invalid }).success).toBe(false);
  const moderate = routes.find((op) => op.method === "PATCH")?.body;
  expect(moderate?.safeParse({ status: "PENDING" }).success).toBe(false);
  expect(moderate?.safeParse({ status: "APPROVED", rating: 5 }).success).toBe(
    false,
  );
});

it("publishes the implemented v1 contract with matching security, inputs and statuses", async () => {
  const spec = await GET().json();
  const result = await validate(spec);
  expect(result.errors ?? []).toEqual([]);
  expect(result.valid).toBe(true);
  expect(spec.servers).toEqual([{ url: "/api/v1" }]);
  const documented = [
    ...contract.matchAll(/^\| `(GET|POST|PATCH|PUT|DELETE) (\/[^`]+)`/gm),
  ]
    .filter(([, , path]) => !path.startsWith("/api/auth/"))
    .map(([, method, path]) => method + " " + path);
  const published = Object.entries(spec.paths).flatMap(([path, methods]) =>
    Object.keys(Object(methods)).map(
      (method) => method.toUpperCase() + " " + path,
    ),
  );
  expect(published.sort()).toEqual(documented.sort());
  expect(operations.map((op) => op.method + " " + op.path).sort()).toEqual(
    published,
  );
  const ids = new Set<string>();
  for (const op of operations) {
    const entry = spec.paths[op.path][op.method.toLowerCase()];
    expect(entry.summary).toBeTruthy();
    ids.add(entry.operationId);
    expect(entry.security).toEqual(
      op.access === "public"
        ? []
        : op.access === "shop"
          ? [{}, { guestCart: [] }, { session: [] }]
          : [{ session: [] }],
    );
    expect(entry.responses[429].headers["Retry-After"]).toBeDefined();
    expect(entry.responses[op.status].description).toBeTruthy();
    if (op.method !== "GET") {
      for (const name of ["Origin", "X-HN-Request"]) {
        expect(entry.parameters).toContainEqual(
          expect.objectContaining({ name, in: "header", required: true }),
        );
      }
    }
    const body = entry.requestBody?.content["application/json"];
    expect(!!body).toBe(!!op.body);
    if (body)
      expect(op.body?.safeParse(body.example).success, op.path).toBe(true);
    const response = entry.responses[op.status].content?.["application/json"];
    expect(!!response).toBe(!!op.response);
    if (response?.example)
      expect(op.response?.safeParse(response.example).success, op.path).toBe(
        true,
      );
  }
  expect(ids.size).toBe(operations.length);
  expect(JSON.stringify(spec.paths)).not.toMatch(
    /"(password|token|requestHash|attemptKey|guestHash|ipAddress)"\s*:/i,
  );
  expect(spec.paths["/fragrances"].get.parameters).toContainEqual(
    expect.objectContaining({
      name: "pageSize",
      schema: expect.objectContaining({ minimum: 1, maximum: 50, default: 20 }),
    }),
  );
});

it("documents a keyed checkout, both creation locations and a replay without Location", async () => {
  const { paths } = await GET().json();
  const checkout = paths["/checkout"].post;
  expect(checkout.parameters).toContainEqual(
    expect.objectContaining({
      name: "Idempotency-Key",
      in: "header",
      required: true,
      schema: expect.objectContaining({ format: "uuid" }),
    }),
  );
  expect(checkout.responses[201].headers.Location.description).toContain(
    "/api/v1/orders/{id}",
  );
  expect(checkout.responses[200].headers).not.toHaveProperty("Location");
  expect(
    paths["/admin/fragrances"].post.responses[201].headers.Location.description,
  ).toContain("/api/v1/admin/fragrances/{id}");
  expect(paths["/admin/brands"].post.responses[201].headers).not.toHaveProperty(
    "Location",
  );
});

it("keeps the published JSON examples in sync with the interactive reference", async () => {
  const { paths } = await GET().json();
  const examples = [...contract.matchAll(/```json\s+([\s\S]*?)```/g)].map(
    ([, json]) => JSON.parse(json),
  );
  expect(
    [
      paths["/checkout"].post.responses[409],
      paths["/finder"].post.requestBody,
      paths["/checkout/quote"].post.responses[200],
      paths["/checkout"].post.requestBody,
      paths["/orders"].get.responses[200],
      paths["/admin/analytics"].get.responses[200],
    ].map((item) => item.content["application/json"].example),
  ).toEqual(examples);
});

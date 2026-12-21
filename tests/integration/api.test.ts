import { expect, it, vi } from "vitest";
import { operations } from "../../src/contracts/catalog-api";
import * as api from "../../src/app/api/v1/[...path]/route";
import { GET as profile } from "../../src/app/api/v1/me/route";

const origin = "http://localhost:3000";
const headers = {
  origin,
  "X-HN-Request": "1",
  "Content-Type": "application/json",
};

function send(
  method: string,
  path: string,
  body?: string,
  input: HeadersInit = headers,
) {
  const request = new Request(origin + "/api/v1/" + path, {
    method,
    headers: input,
    body,
  });
  if (path === "me") return profile(request);
  const handler = Object.entries(api).find(([name]) => name === method)?.[1];
  if (!handler) throw new Error("No exported handler for " + method);
  return handler(request, {
    params: Promise.resolve({ path: path.split("?")[0].split("/") }),
  });
}

it("protects every admin and customer operation before reading anonymous input", async () => {
  for (const op of operations.filter(
    (op) => op.access === "admin" || op.access === "customer",
  )) {
    const path = op.path.slice(1).replace(/\{\w+\}/g, crypto.randomUUID());
    const response = await send(op.method, path);
    expect(response.status, op.method + " " + path).toBe(401);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toMatchObject({
      error: {
        code: "AUTH_REQUIRED",
        requestId: response.headers.get("x-request-id"),
      },
    });
  }
});

it("rejects invalid transport, extra fields and oversized JSON without reflecting the input", async () => {
  const invalid = "synthetic-private-value";
  for (const [response, status, code] of [
    [
      await send("DELETE", "cart", undefined, { origin }),
      403,
      "ORIGIN_REJECTED",
    ],
    [await send("GET", "fragrances?page=1&page=2"), 422, "VALIDATION_ERROR"],
    [await send("POST", "finder", invalid), 400, "BAD_REQUEST"],
    [
      await send("POST", "finder", "{}", {
        ...headers,
        "Content-Type": "text/plain",
      }),
      415,
      "UNSUPPORTED_MEDIA_TYPE",
    ],
    [
      await send("POST", "finder", JSON.stringify({ mood: invalid })),
      422,
      "VALIDATION_ERROR",
    ],
    [
      await send("POST", "finder", JSON.stringify({ q: "₱".repeat(22000) })),
      413,
      "BODY_TOO_LARGE",
    ],
  ] as const) {
    expect(response.status).toBe(status);
    const result = await response.json();
    expect(result.error.code).toBe(code);
    expect(JSON.stringify(result)).not.toContain(invalid);
  }
  const mismatch = await send("PUT", "fragrances");
  expect(mismatch.status).toBe(405);
  expect(mismatch.headers.get("allow")).toBe("GET");
});

it("limits Finder independently and allows requests in the next window", async () => {
  const now = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now + 61000);
  try {
    const attempt = () => send("POST", "finder", "{");
    for (let i = 0; i < 30; i++) expect((await attempt()).status).toBe(400);
    const limited = await attempt();
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe("60");
    expect((await send("GET", "fragrances?page=0")).status).toBe(422);
    clock.mockReturnValue(now + 121000);
    expect((await attempt()).status).toBe(400);
  } finally {
    clock.mockRestore();
  }
});

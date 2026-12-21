import { afterEach, expect, it, vi } from "vitest";
import { cart, order, place } from "@/contracts/commerce";
import { requests } from "@/contracts/api-examples";
import { joinCart, request, StoreError } from "./request";
import { z } from "zod";

afterEach(() => vi.unstubAllGlobals());

it("sends the same COD method and key on manual retry after a damaged response", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response("", { status: 201 }))
    .mockResolvedValueOnce(
      new Response("", { status: 429, headers: { "Retry-After": "3" } }),
    );
  vi.stubGlobal("fetch", fetch);
  const key = crypto.randomUUID();
  const body = {
    ...place.parse(requests["POST /checkout"]),
    method: "COD",
    simulation: "APPROVE",
  };
  const submit = () => request("checkout", order, "POST", body, key);
  await expect(submit()).rejects.not.toBeInstanceOf(StoreError);
  await expect(submit()).rejects.toMatchObject({ status: 429, retryAfter: 3 });
  expect(fetch.mock.calls[1]).toEqual(fetch.mock.calls[0]);
  expect(fetch.mock.calls[0][1]).toMatchObject({
    body: JSON.stringify(body),
    headers: { "Idempotency-Key": key },
  });
});

it.each([
  ["/compare", "/compare"],
  ["/compare?next=/admin", "/account"],
  ["/fragrances/pearl?sku=", "/fragrances/pearl?sku="],
  ["/fragrances/pearl?sku=HN-30", "/fragrances/pearl?sku=HN-30"],
  ["/fragrances/pearl?sku=HN-30&next=/admin", "/account"],
  ["//example.org/fragrances/pearl?sku=", "/account"],
])(
  "limits bottle return paths after sign-in for %s",
  async (next, destination) => {
    const replace = vi.fn();
    vi.stubGlobal("window", { location: { replace } });
    vi.stubGlobal("fetch", async () =>
      Response.json({
        data: { cart: { lines: [], subtotal: 0 }, reducedVariantIds: [] },
      }),
    );
    await joinCart(next);
    expect(replace).toHaveBeenCalledWith(destination);
  },
);

it("keeps throttling independent of a damaged error body", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response("not JSON", {
        status: 429,
        headers: { "Retry-After": "8" },
      }),
    ),
  );
  await expect(request("cart", cart)).rejects.toMatchObject({
    status: 429,
    retryAfter: 8,
  });
});

it.each(["UNRECOGNIZED", "INTERNAL_ERROR"])(
  "does not treat 422 %s as a confirmed rejection",
  async (code) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          {
            error: {
              code,
              requestId: crypto.randomUUID(),
              message: "Invalid response",
            },
          },
          { status: 422 },
        ),
      ),
    );
    await expect(request("cart", cart)).rejects.not.toBeInstanceOf(StoreError);
  },
);

it("rejects unexpected success statuses and extra response fields", async () => {
  const data = { lines: [], subtotal: 0 };
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ data }, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ data, extra: true }))
      .mockResolvedValueOnce(
        Response.json({ data: { id: crypto.randomUUID() } }, { status: 201 }),
      ),
  );
  await expect(request("cart", cart)).rejects.toThrow();
  await expect(request("cart", cart)).rejects.toThrow();
  await expect(
    request(
      "admin/inventory/" + crypto.randomUUID() + "/adjustments",
      z.unknown(),
      "POST",
      { expectedOnHand: 0, delta: 1, reason: "Receipt" },
    ),
  ).rejects.toThrow();
});

it("accepts a bodyless clear only with the declared 204 status", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({}, { status: 200 }));
  vi.stubGlobal("fetch", fetch);
  await expect(
    request("cart", z.undefined(), "DELETE"),
  ).resolves.toBeUndefined();
  expect(fetch.mock.calls[0][1].headers).toEqual({ "X-HN-Request": "1" });
  await expect(request("cart", z.undefined(), "DELETE")).rejects.toThrow();
});

it("preserves the reason, field feedback and retry delay of a rejected write", async () => {
  const error = {
    code: "VALIDATION_ERROR",
    message: "Check the submitted fields.",
    requestId: crypto.randomUUID(),
    fields: { quantity: ["Check the value and allowed range."] },
  };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ error }, { status: 422 }))
    .mockResolvedValueOnce(
      Response.json(
        {
          error: {
            code: "RATE_LIMITED",
            message: "Wait",
            requestId: error.requestId,
          },
        },
        { status: 429, headers: { "Retry-After": "7" } },
      ),
    );
  vi.stubGlobal("fetch", fetch);
  await expect(
    request("cart/items/" + crypto.randomUUID(), cart, "PUT", { quantity: 0 }),
  ).rejects.toMatchObject({ detail: error, status: 422 });
  await expect(request("cart", cart)).rejects.toMatchObject({
    status: 429,
    detail: { code: "RATE_LIMITED" },
    retryAfter: 7,
  });
});

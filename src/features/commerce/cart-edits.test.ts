import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { cartEdits, cartQuery, type CartState } from "./cart-edits";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const pearl = {
  id: crypto.randomUUID(),
  label: "Pearl 50 ml",
  quantity: "add",
} as const;
const iris = {
  id: crypto.randomUUID(),
  label: "Iris 30 ml",
  quantity: "add",
} as const;
function cart(quantity: number) {
  return {
    lines: quantity
      ? [
          {
            variantId: iris.id,
            fragranceId: iris.id,
            sku: "IRIS-30",
            name: "Iris",
            sizeMl: 30,
            concentration: "EDP",
            unitPrice: 190000,
            state: "READY",
            quantity,
          },
        ]
      : [],
    subtotal: quantity * 190000,
  };
}
function start() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(cartQuery.queryKey, cart(0));
  const state: CartState = { pending: [], notice: "" };
  const edits = cartEdits(client, (s) => Object.assign(state, s));
  edits.enqueue(pearl);
  edits.enqueue(iris);
  return { client, edits, state };
}

it("continues after a stock rejection using the refreshed quantity", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json(
        {
          error: {
            code: "OUT_OF_STOCK",
            requestId: "stock",
            message: "Sold out.",
          },
        },
        { status: 409 },
      ),
    )
    .mockResolvedValueOnce(Response.json({ data: cart(2) }))
    .mockResolvedValueOnce(Response.json({ data: cart(3) }));
  vi.stubGlobal("fetch", fetch);
  const { client, state } = start();
  await vi.waitFor(() => expect(state.pending).toHaveLength(0));
  expect(client.getQueryData(cartQuery.queryKey)).toEqual(cart(3));
  expect(fetch).toHaveBeenLastCalledWith(
    "/api/v1/cart/items/" + iris.id,
    expect.objectContaining({ body: '{"quantity":3}' }),
  );
  expect(state.notice).toContain(pearl.label);
});

it("reports the unconfirmed bottle and stops unsent adds until a refresh succeeds", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: {} }))
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce(Response.json({ data: cart(1) }));
  vi.stubGlobal("fetch", fetch);
  const { edits, state, client } = start();
  await vi.waitFor(() => expect(state.pending).toHaveLength(0));
  expect(state.notice).toContain(pearl.label);
  expect(state.notice).toContain("unconfirmed");
  expect(state.notice).toContain(iris.label);
  expect(state.notice).toContain("not sent");
  edits.enqueue(iris);
  expect(fetch).toHaveBeenCalledTimes(2);
  await edits.refresh();
  expect(client.getQueryData(cartQuery.queryKey)).toEqual(cart(1));
  expect(fetch).toHaveBeenCalledTimes(3);
});

it("honors Retry-After even when the store returns an unreadable rate limit", async () => {
  vi.useFakeTimers();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response("busy", { status: 429, headers: { "Retry-After": "2" } }),
    )
    .mockResolvedValueOnce(Response.json({ data: cart(0) }));
  vi.stubGlobal("fetch", fetch);
  const { state, edits } = start();
  await vi.advanceTimersByTimeAsync(1900);
  edits.enqueue(iris);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(state.notice).toContain("not sent");
  await vi.advanceTimersByTimeAsync(100);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch).toHaveBeenLastCalledWith(
    "/api/v1/cart",
    expect.objectContaining({ method: "GET" }),
  );
});

it("requires cart review after an unconfirmed edit even if a later add succeeds", async () => {
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(new TypeError("connection lost"))
    .mockResolvedValueOnce(Response.json({ data: cart(1) }))
    .mockResolvedValueOnce(Response.json({ data: cart(2) }));
  vi.stubGlobal("fetch", fetch);
  const { client, state, edits } = start();
  await vi.waitFor(() =>
    expect(client.getQueryData(cartQuery.queryKey)).toEqual(cart(1)),
  );
  edits.enqueue(iris);
  await vi.waitFor(() =>
    expect(client.getQueryData(cartQuery.queryKey)).toEqual(cart(2)),
  );
  expect(state.reviewRequired).toBe(true);
  edits.reviewed();
  expect(state.reviewRequired).toBe(false);
});

it("blocks new writes during sign-out and keeps the confirmed count if sign-out fails", async () => {
  const save = Promise.withResolvers<Response>();
  const fetch = vi.fn().mockReturnValueOnce(save.promise);
  vi.stubGlobal("fetch", fetch);
  const { client, state, edits } = start();
  expect(edits.beginIdentityChange("sign-out")).toBe(true);
  edits.enqueue(iris);
  expect(state.notice).toContain("Iris 30 ml not sent");
  edits.identityUnchanged();
  save.resolve(Response.json({ data: cart(2) }));
  await vi.waitFor(() => expect(state.pending).toHaveLength(0));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(client.getQueryData(cartQuery.queryKey)).toEqual(cart(2));
});

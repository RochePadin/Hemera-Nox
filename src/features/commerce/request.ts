import { z } from "zod";
import { merge } from "@/contracts/commerce";
import { mediaUpload, type Purpose } from "@/contracts/media";
import {
  errorCodes,
  matchingOperations,
  storeFailure,
} from "@/contracts/catalog-api";

export class StoreError extends Error {
  constructor(
    readonly status: number,
    readonly detail: z.infer<typeof storeFailure>["error"] | undefined,
    readonly retryAfter?: number,
  ) {
    super(detail?.message ?? "Too many requests. Please wait before retrying.");
  }
}

export async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  method = "GET",
  body?: unknown,
  key?: string,
  signal?: AbortSignal,
) {
  const op = matchingOperations(path.split("?")[0].split("/")).find(
    (entry) => entry.method === method,
  );
  if (!op) throw new Error("Unknown store operation");
  const binary = body instanceof File;
  const response = await fetch("/api/v1/" + path, {
    signal,
    method,
    cache: "no-store",
    headers: {
      "X-HN-Request": "1",
      ...(body === undefined
        ? {}
        : { "Content-Type": binary ? body.type : "application/json" }),
      ...(op.replay ? { [op.replay.header]: op.replay.key.parse(key) } : {}),
    },
    body: binary ? body : JSON.stringify(body),
  });
  if (!response.ok) {
    const seconds = response.headers.get("Retry-After");
    const delay = seconds && /^\d+$/.test(seconds) ? Number(seconds) : 0;
    const result = storeFailure.safeParse(
      await response.json().catch(() => null),
    );
    const detail =
      result.success &&
      errorCodes[response.status]?.includes(result.data.error.code)
        ? result.data.error
        : undefined;
    // A rate limit still applies when the response body is unreadable.
    if (!detail && response.status !== 429)
      throw new Error("Unconfirmed store response");
    throw new StoreError(
      response.status,
      detail,
      delay > 0 && delay * 1000 <= 2 ** 31 - 1 ? delay : undefined,
    );
  }
  if (response.status !== op.status && response.status !== op.replay?.status)
    throw new Error("Unexpected store response status");
  if (response.status === 204) return schema.parse(undefined);
  if (!op.response) throw new Error("Missing store response schema");
  const envelope = op.response.parse(await response.json());
  return schema.parse(envelope.data);
}

export async function uploadMedia(
  file: File,
  purpose: Purpose,
  signal: AbortSignal,
) {
  return (
    await request(
      "media?purpose=" + purpose,
      mediaUpload,
      "POST",
      file,
      undefined,
      signal,
    )
  ).id;
}

export function message(error: unknown) {
  return error instanceof StoreError
    ? error.message
    : "We couldn't reach the store. Please try again.";
}

export async function joinCart(next?: string) {
  let path = "/account";
  try {
    const result = await request("cart/merge", merge, "POST");
    if (result.reducedVariantIds.length) path = "/cart?reduced=1";
    else if (
      typeof next === "string" &&
      /^\/(checkout|wishlist|cart|compare|fragrances\/[a-z0-9-]+(?:\?sku=(?:[A-Z0-9-]{3,48})?)?)$/.test(
        next,
      )
    )
      path = next;
  } catch (error) {
    path =
      error instanceof StoreError && error.status === 403
        ? "/admin"
        : "/cart?merge=retry";
  }
  window.location.replace(path);
}

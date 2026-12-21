import { z } from "zod";
import pino from "pino";
import { matchingOperations, pathField } from "@/contracts/catalog-api";
import { storeRequest } from "@/server/modules/commerce/service";
import { currentActor } from "@/server/auth";
import { authorize } from "@/server/auth/policy";
import { CatalogError } from "@/server/modules/catalog/model";

type Context = { params: Promise<{ path: string[] }> };
const log = pino({ base: undefined });
let windowStart = 0,
  finderRequests = 0,
  requests = 0;
const attempts = new Map<string, number>();

async function readBody(request: Request) {
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/json"
  )
    throw new CatalogError("UNSUPPORTED_MEDIA_TYPE", "Send a JSON body.", 415);
  const reader = request.body?.getReader();
  if (!reader)
    throw new CatalogError("BAD_REQUEST", "Missing request body.", 400);
  const bytes = new Uint8Array(65536);
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.length > bytes.length) {
      await reader.cancel();
      throw new CatalogError("BODY_TOO_LARGE", "Request exceeds 64 KiB.", 413);
    }
    bytes.set(value, size);
    size += value.length;
  }
  try {
    const data: unknown = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)),
    );
    return data;
  } catch {
    throw new CatalogError("BAD_REQUEST", "Malformed JSON.", 400);
  }
}

function databaseCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return;
  if ("code" in error && typeof error.code === "string") return error.code;
  if ("cause" in error) return databaseCode(error.cause);
}

async function handle(request: Request, context: Context) {
  const requestId = crypto.randomUUID();
  const headers = new Headers({
    "Cache-Control": "no-store",
    "X-Request-Id": requestId,
  });
  const path = (await context.params).path;
  const routes = matchingOperations(path);
  const op = routes.find((r) => r.method === request.method);
  function failure(
    status: number,
    code: string,
    message: string,
    fields?: Record<string, string[]>,
  ) {
    log.info({
      requestId,
      status,
      code,
      method: request.method,
      route: op?.path,
    });
    return Response.json(
      { error: { code, message, requestId, fields } },
      { status, headers },
    );
  }
  if (!routes.length) return failure(404, "NOT_FOUND", "Unknown route.");
  if (!op) {
    headers.set("Allow", routes.map((r) => r.method).join(", "));
    return failure(405, "METHOD_NOT_ALLOWED", "Unsupported method.");
  }
  const now = Date.now();
  if (now - windowStart >= 60000) {
    windowStart = now;
    finderRequests = 0;
    requests = 0;
    attempts.clear();
  }
  if (op.path === "/finder" ? ++finderRequests > 30 : ++requests > 120) {
    headers.set(
      "Retry-After",
      String(Math.ceil((windowStart + 60000 - now) / 1000)),
    );
    return failure(429, "RATE_LIMITED", "Try again later.");
  }
  try {
    if (
      request.method !== "GET" &&
      (request.headers.get("origin") !== process.env.BETTER_AUTH_URL ||
        request.headers.get("x-hn-request") !== "1" ||
        request.headers.get("sec-fetch-site") === "cross-site")
    )
      return failure(403, "ORIGIN_REJECTED", "Use the local store.");
    const actor =
      op.access === "public" ? null : await currentActor(request.headers);
    if (!actor && (op.access === "customer" || op.access === "admin"))
      return failure(401, "AUTH_REQUIRED", "Please sign in.");
    if (
      actor &&
      authorize(actor, op.access === "admin" ? "ADMIN" : "CUSTOMER") !== 200
    )
      return failure(
        403,
        "FORBIDDEN",
        "This account cannot perform that action.",
      );
    if (op.path === "/checkout" && actor) {
      const count = (attempts.get(actor.id) ?? 0) + 1;
      attempts.set(actor.id, count);
      if (count > 10) {
        headers.set(
          "Retry-After",
          String(Math.ceil((windowStart + 60000 - now) / 1000)),
        );
        return failure(429, "RATE_LIMITED", "Wait before retrying checkout.");
      }
    }
    op.path
      .slice(1)
      .split("/")
      .forEach((part, i) => {
        if (part.startsWith("{")) pathField(part.slice(1, -1)).parse(path[i]);
      });
    const url = new URL(request.url);
    try {
      decodeURIComponent(url.search);
    } catch {
      return failure(400, "BAD_REQUEST", "Malformed query encoding.");
    }
    const params = url.searchParams;
    if (new Set(params.keys()).size !== params.size)
      return failure(422, "VALIDATION_ERROR", "Use each filter once.");
    const query = Object.fromEntries(params);
    op.query.parse(query);
    // Next can provide an empty stream even on a bodyless POST, PUT or DELETE.
    if (!op.body && request.body) {
      const reader = request.body.getReader();
      if (!(await reader.read()).done) {
        await reader.cancel();
        return failure(400, "BAD_REQUEST", "Body not allowed.");
      }
    }
    const body: unknown = op.body
      ? op.body.parse(await readBody(request))
      : undefined;
    if (request.method === "PATCH" && !Object.keys(Object(body)).length)
      return failure(422, "VALIDATION_ERROR", "Provide at least one field.");
    const token = request.headers
      .get("cookie")
      ?.match(/(?:^|;\s*)hn_cart=([0-9a-f]{64})(?:;|$)/)?.[1];
    let key: string | undefined;
    if (op.replay) {
      const raw = request.headers.get(op.replay.header);
      if (!raw)
        return failure(400, "BAD_REQUEST", "An Idempotency-Key is required.");
      key = op.replay.key.parse(raw);
    }
    const { data, meta, issued, created } = await storeRequest(
      actor,
      request.method,
      path,
      query,
      body,
      token,
      key,
    );
    if (op.path === "/admin/activity/export" && typeof data === "string") {
      headers.set("Content-Type", "text/csv; charset=utf-8");
      headers.set("Content-Disposition", 'attachment; filename="activity.csv"');
      headers.set("X-Content-Type-Options", "nosniff");
      return new Response(data, { headers });
    }
    if (op.status === 204) return new Response(null, { status: 204, headers });
    const status =
      created === false && op.replay ? op.replay.status : op.status;
    const payload = JSON.stringify({ data, meta });
    if (!op.response?.safeParse(JSON.parse(payload)).success)
      return failure(500, "INTERNAL_ERROR", "Unexpected store response.");
    if (
      op.location &&
      created !== false &&
      data &&
      typeof data === "object" &&
      "id" in data
    )
      headers.set("Location", op.location.replace("{id}", String(data.id)));
    if (issued || op.path === "/cart/merge") {
      const secure = process.env.BETTER_AUTH_URL?.startsWith("https:")
        ? "; Secure"
        : "";
      headers.set(
        "Set-Cookie",
        `hn_cart=${issued ?? ""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${issued ? 2592000 : 0}${secure}`,
      );
    }
    headers.set("Content-Type", "application/json");
    return new Response(payload, { status, headers });
  } catch (error) {
    if (error instanceof CatalogError)
      return failure(error.status, error.code, error.message);
    if (error instanceof z.ZodError) {
      const fields: Record<string, string[]> = {};
      for (const issue of error.issues)
        fields[issue.path.join(".") || "request"] = [
          "Check the value and allowed range.",
        ];
      return failure(
        422,
        "VALIDATION_ERROR",
        "Check the submitted fields.",
        fields,
      );
    }
    const code = databaseCode(error);
    if (code === "23505")
      return failure(
        409,
        "DUPLICATE",
        "That name, slug, SKU or size already exists.",
      );
    if (code === "23503")
      return failure(
        409,
        "IN_USE",
        "Check the referenced items before changing this record.",
      );
    return failure(
      500,
      "INTERNAL_ERROR",
      "The store is temporarily unavailable.",
    );
  }
}

export {
  handle as GET,
  handle as POST,
  handle as PATCH,
  handle as DELETE,
  handle as PUT,
};

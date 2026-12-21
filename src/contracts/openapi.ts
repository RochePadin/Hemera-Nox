import { z } from "zod";
import { operations, pathField, type Operation } from "./catalog-api";
import { requests, responses, stockConflict } from "./api-examples";

const errors = {
  400: "Malformed data, unexpected body or missing idempotency key",
  401: "Sign in to continue",
  403: "Role, account status or origin rejected",
  404: "Resource unavailable to this caller",
  405: "Method not allowed",
  409: "Duplicate, protected reference, stale state, stock or checkout conflict",
  413: "Body exceeds the operation limit",
  415: "Unsupported request content type",
  422: "Invalid input, empty cart, unavailable coupon or ineligible review",
  429: "Request limit reached",
  500: "Unexpected server failure",
  503: "Transient transaction failure after retries",
};

const descriptions: Record<string, string> = {
  "/admin/analytics":
    "Orders created from the inclusive start up to the exclusive end. Use UTC timestamps with seconds and up to three fractional digits. Maximum 366 days. Counts all attempts. Revenue is collected payments less completed refunds, including retained shipping.",
  "/fragrances/{slug}/reviews":
    "Only approved reviews are public. Submit once per fragrance after delivery. New reviews are pending moderation.",
  "/admin/reviews/{id}":
    "Approve to publish or reject to hide. The latest decision sets the moderator and time.",
  "/fragrances":
    "All size, price and availability filters must match the same variant. Combine filters with AND.",
  "/finder":
    "Omit indifferent answers. Returns up to three available matches under the optional unit budget. Limit 30 requests per minute.",
  "/cart/merge":
    "Call once after sign-in. Consumes the guest cart and reports quantities capped at ten.",
  "/cart/items/{variantId}":
    "PUT sets an absolute quantity. A cart reserves no stock.",
  "/checkout/quote":
    "Send {} or one uppercase couponCode. Active codes apply from startsAt up to but excluding endsAt. Round down to whole centavos before adding PHP 150 shipping. Copy data into expected. An unavailable code returns 422 INVALID_COUPON.",
  "/admin/coupons":
    "Codes are unique and immutable. Use 3–32 uppercase letters or digits. Start must precede end. The active filter checks the enabled flag independently of the schedule.",
  "/admin/coupons/{id}":
    "Change the percentage, UTC schedule or enabled flag. Existing receipts retain their original code and discount.",
  "/checkout":
    "Use a new UUID for each attempt. Retry an uncertain result with identical input and key. New attempts recheck the coupon and return 422 INVALID_COUPON or 409 QUOTE_CHANGED if needed. A decline creates a failed receipt and preserves the cart. Choose COD, GCASH, MAYA, MARIBANK, UNIONBANK, BDO or BPI. COD requires APPROVE and remains unpaid until delivery. Omit method for legacy simulation. Approval deducts stock. Limit 10 attempts per minute per customer.",
  "/admin/inventory/{variantId}/adjustments":
    "Use the last observed balance and a nonzero delta. Refresh on conflict.",
  "/admin/orders/{id}/transitions":
    "Advance CONFIRMED or legacy PAID to PROCESSING, SHIPPED and DELIVERED in order. Supply trackingRef only when shipping. Cancel before shipment to void or refund and restock once. Record failed delivery, then inspect on warehouse return.",
};
const titles: Record<string, string> = {
  "GET /fragrances/{slug}/reviews": "List approved reviews",
  "POST /fragrances/{slug}/reviews": "Review a delivered fragrance",
  "GET /me/reviews": "List my reviews",
  "GET /admin/reviews": "List reviews for moderation",
  "PATCH /admin/reviews/{id}": "Moderate a review",
  "GET /me": "Read my profile",
  "POST /finder": "Find a fragrance",
  "GET /cart": "View cart",
  "DELETE /cart": "Clear cart",
  "PUT /cart/items/{variantId}": "Set cart quantity",
  "DELETE /cart/items/{variantId}": "Remove a cart item",
  "POST /cart/merge": "Merge the guest cart",
  "GET /wishlist": "List saved fragrances",
  "PUT /wishlist/items/{fragranceId}": "Save a fragrance",
  "DELETE /wishlist/items/{fragranceId}": "Remove a saved fragrance",
  "POST /checkout/quote": "Quote the current cart",
  "POST /checkout": "Place a simulated order",
  "GET /admin/dashboard": "Read store metrics",
  "GET /admin/analytics": "Report sales by order date",
  "GET /admin/inventory": "List stock balances",
  "PATCH /admin/inventory/{variantId}": "Set the low stock threshold",
  "POST /admin/inventory/{variantId}/adjustments": "Adjust stock",
  "POST /admin/orders/{id}/transitions": "Update fulfillment or cancel",
};
const actions: Record<string, string> = {
  PUT: "Set",
  GET: "Read",
  POST: "Create",
  PATCH: "Update",
  DELETE: "Delete",
};

function summary(op: Operation) {
  const resource =
    op.path
      .split("/")
      .filter((part) => part && !part.startsWith("{"))
      .at(-1) ?? "";
  return (
    titles[op.method + " " + op.path] ??
    (op.method === "GET" && !op.path.endsWith("}")
      ? "List " + resource
      : actions[op.method] + " " + resource.replace(/s$/, ""))
  );
}

function parameters(op: Operation) {
  const params: object[] = [];
  for (const [, name] of op.path.matchAll(/\{(\w+)\}/g)) {
    params.push({
      in: "path",
      name,
      required: true,
      schema: z.toJSONSchema(pathField(name)),
    });
  }
  // Document the bounded values produced by the URL parsers, including defaults.
  const query = z.toJSONSchema(op.query, { unrepresentable: "any" });
  const input = z.toJSONSchema(op.query, {
    io: "input",
    unrepresentable: "any",
  });
  for (const [name, schema] of Object.entries(query.properties ?? {})) {
    params.push({
      in: "query",
      name,
      schema,
      required: input.required?.includes(name),
    });
  }
  if (op.method !== "GET") {
    for (const [name, value] of [
      [
        "Origin",
        process.env.BETTER_AUTH_URL === "http://localhost:3100"
          ? "http://localhost:3100"
          : "http://localhost:3000",
      ],
      ["X-HN-Request", "1"],
    ]) {
      params.push({
        in: "header",
        name,
        required: true,
        schema: { type: "string", const: value },
        example: value,
      });
    }
  }
  if (op.replay)
    params.push({
      in: "header",
      name: op.replay.header,
      required: true,
      schema: z.toJSONSchema(op.replay.key),
      description: "New UUID per attempt. Reuse only for identical retries.",
    });
  return params;
}

const access = {
  admin: "Active ADMIN session required.",
  customer: "Active CUSTOMER session. Own resources only.",
  shop: "Guest cookie or active CUSTOMER session. Administrators cannot shop.",
  public: "Public catalog. No session required.",
};
const requestId = {
  "X-Request-Id": { schema: { type: "string", format: "uuid" } },
};
const content = (schema: object, example?: unknown) => ({
  "application/json": { schema, example },
});

export function catalogPaths(errorSchema: z.ZodType) {
  const paths: Record<string, Record<string, unknown>> = {};
  const failure = z.toJSONSchema(errorSchema);
  for (const op of operations) {
    const key = op.method + " " + op.path;
    const checkout = op.path === "/checkout";
    const profile = op.path === "/me";
    const admin = op.access === "admin";
    const shopping = op.access === "shop";
    const tag = op.path.includes("/reviews")
      ? "Reviews"
      : profile
        ? "Identity"
        : admin
          ? /^\/admin\/(orders|customers|dashboard|analytics|coupons)/.test(
              op.path,
            )
            ? "Store operations"
            : "Catalog management"
          : op.access === "public"
            ? "Discovery"
            : /^\/(orders|checkout)/.test(op.path)
              ? "Checkout and orders"
              : "Cart and wishlist";
    const upload = op.path === "/media",
      download = op.path === "/media/{id}";
    const mediaContent = {
      "image/jpeg": { schema: { type: "string", format: "binary" } },
      "video/webm": { schema: { type: "string", format: "binary" } },
    };
    const response = download
      ? mediaContent
      : op.path === "/admin/activity/export"
        ? { "text/csv": { schema: { type: "string" } } }
        : op.response && content(z.toJSONSchema(op.response), responses[key]);
    const statuses = new Set<number>([422, 429, 500]);
    if (!profile) for (const code of [400, 404, 405]) statuses.add(code);
    if (admin || op.access === "customer") statuses.add(401);
    if (op.access !== "public" || op.method !== "GET") statuses.add(403);
    if (upload) statuses.add(503);
    if (op.body || upload) {
      statuses.add(413);
      statuses.add(415);
    }
    if (op.access !== "public" && op.method !== "GET") statuses.add(409);
    if (checkout || op.path.endsWith("/transitions")) statuses.add(503);
    const failed = Object.fromEntries(
      Object.entries(errors)
        .filter(([code]) => statuses.has(Number(code)))
        .map(([code, description]) => [
          code,
          {
            description,
            content: content(
              failure,
              checkout && code === "409" ? stockConflict : undefined,
            ),
            headers: {
              ...requestId,
              ...(code === "429"
                ? {
                    "Retry-After": {
                      schema: { type: "integer", minimum: 1 },
                      description: "Seconds until retry",
                    },
                  }
                : code === "405"
                  ? { Allow: { schema: { type: "string" } } }
                  : {}),
            },
          },
        ]),
    );
    const path = (paths[op.path] ??= {});
    path[op.method.toLowerCase()] = {
      operationId: profile
        ? "getMyProfile"
        : op.method.toLowerCase() + op.path.replace(/[^a-zA-Z]+/g, "_"),
      tags: [tag],
      summary: summary(op),
      description: [access[op.access], descriptions[op.path]]
        .filter(Boolean)
        .join(" "),
      parameters: parameters(op),
      security:
        op.access === "public"
          ? []
          : shopping
            ? [{}, { guestCart: [] }, { session: [] }]
            : [{ session: [] }],
      ...(upload
        ? {
            requestBody: {
              required: true,
              content: Object.fromEntries(
                [
                  "image/jpeg",
                  "image/webp",
                  "image/png",
                  "video/mp4",
                  "video/webm",
                ].map((mime) => [
                  mime,
                  { schema: { type: "string", format: "binary" } },
                ]),
              ),
            },
          }
        : op.body
          ? {
              requestBody: {
                required: true,
                content: content(
                  {
                    ...z.toJSONSchema(op.body, { io: "input" }),
                    ...(op.method === "PATCH" ? { minProperties: 1 } : {}),
                  },
                  requests[key],
                ),
              },
            }
          : {}),
      responses: {
        [op.status]: {
          description:
            op.status === 204
              ? "No content"
              : op.status === 201
                ? "Created"
                : "Success",
          content: response,
          headers: {
            ...requestId,
            ...(op.location
              ? {
                  Location: {
                    description: op.location,
                    schema: { type: "string" },
                  },
                }
              : {}),
          },
        },
        ...(op.replay
          ? {
              [op.replay.status]: {
                description: "Idempotent replay",
                content: response,
                headers: requestId,
              },
            }
          : {}),
        ...(download
          ? {
              206: {
                description: "Authorized byte range",
                content: mediaContent,
              },
              416: { description: "Range not satisfiable" },
            }
          : {}),
        ...failed,
      },
    };
  }
  return paths;
}

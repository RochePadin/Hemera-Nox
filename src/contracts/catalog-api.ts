import * as staff from "./access";
import * as cases from "./returns";
import { mediaQuery, mediaUpload } from "./media";
import { z } from "zod";
import * as c from "./catalog";
import * as shop from "./commerce";
import * as r from "./reviews";
import * as offers from "./coupons";
import { customerProfile } from "./identity";

const none = z.strictObject({});
export const errorCodes: Record<number, string[]> = {
  400: ["BAD_REQUEST"],
  401: ["AUTH_REQUIRED"],
  403: ["FORBIDDEN", "ORIGIN_REJECTED"],
  404: ["NOT_FOUND"],
  405: ["METHOD_NOT_ALLOWED"],
  409: [
    "DUPLICATE",
    "IN_USE",
    "INVALID_STATE",
    "STALE_STOCK",
    "OUT_OF_STOCK",
    "ITEM_UNAVAILABLE",
    "QUOTE_CHANGED",
    "IDEMPOTENCY_CONFLICT",
  ],
  413: ["BODY_TOO_LARGE"],
  416: ["RANGE_NOT_SATISFIABLE"],
  415: ["UNSUPPORTED_MEDIA_TYPE"],
  422: [
    "VALIDATION_ERROR",
    "EMPTY_CART",
    "REVIEW_INELIGIBLE",
    "INVALID_COUPON",
  ],
  429: ["RATE_LIMITED"],
  500: ["INTERNAL_ERROR"],
  503: ["TEMPORARILY_UNAVAILABLE"],
};
export const storeFailure = z.strictObject({
  error: z.strictObject({
    code: z.enum(Object.values(errorCodes).flat()),
    message: z.string().min(1),
    requestId: z.string().min(1),
    fields: z.record(z.string(), z.array(z.string())).optional(),
  }),
});
const brand = c.publicBrand;
const collection = c.reference.extend({ id: c.id });
const term = c.term.extend({ id: c.id });
const managed = { archived: z.boolean() };
const product = c.product.extend({ id: c.id, status: z.enum(c.statuses) });
const variant = c.variant.extend({ id: c.id, fragranceId: c.id, ...managed });
const count = z.int().nonnegative();
const stock = c.threshold.extend({
  sku: c.variant.shape.sku,
  variantId: c.id,
  onHand: count,
  low: z.boolean(),
});
export const movement = c.adjustment.omit({ expectedOnHand: true }).extend({
  id: c.id,
  variantId: c.id,
  actorId: z.string(),
  cause: z.enum(["ADJUSTMENT", "SALE", "REVERSAL", "RETURN"]),
  orderItemId: c.id.nullable(),
  inspectionLineId: c.id.nullable(),
  balanceAfter: count,
  createdAt: z.iso.datetime(),
});
const card = c.card;
const detail = card.extend({
  distribution: z.array(count).length(5),
  ratingCount: count,
  averageRating: z.number().min(1).max(5).nullable(),
  story: c.product.shape.story,
  moods: c.product.shape.moods,
  occasions: c.product.shape.occasions,
  collections: z.array(collection),
  notes: z.strictObject({
    top: z.array(term),
    heart: z.array(term),
    base: z.array(term),
  }),
  accords: z.array(term),
  variants: z.array(c.publicVariant),
});
const facets = z.strictObject({
  notes: z.array(term),
  accords: z.array(term),
  families: z.array(z.enum(c.families)),
  intensities: z.array(z.enum(c.intensities)),
  concentrations: z.array(z.enum(c.concentrations)),
  sizesMl: z.array(count),
  moods: z.array(z.enum(c.moods)),
  occasions: z.array(z.enum(c.occasions)),
});
const meta = z.strictObject({
  page: count,
  pageSize: count,
  total: count,
  totalPages: count,
});
export type Operation = {
  access: "public" | "shop" | "customer" | "admin";
  path: string;
  method: string;
  query: z.ZodType;
  body?: z.ZodType;
  response?: z.ZodObject;
  status: number;
  location?: string;
  replay?: { header: string; key: typeof c.id; status: number };
};
export const operations: Operation[] = [];

function add(
  path: string,
  method: string,
  result?: z.ZodType,
  body?: z.ZodType,
  query: z.ZodType = none,
  success: number | Pick<Operation, "location" | "replay"> = method === "DELETE"
    ? 204
    : method === "POST"
      ? 201
      : 200,
  paginated = false,
) {
  const response =
    result &&
    (paginated
      ? z.strictObject({ data: z.array(result), meta })
      : z.strictObject({ data: result }));
  const access = path.startsWith("/admin/")
    ? "admin"
    : path.startsWith("/cart") && path !== "/cart/merge"
      ? "shop"
      : /^\/(checkout|orders|wishlist|cart\/merge|me)(?:\/|$)/.test(path) ||
          (method === "POST" &&
            (path === "/fragrances/{slug}/reviews" || path === "/media"))
        ? "customer"
        : "public";
  const resultStatus =
    typeof success === "number"
      ? { status: success }
      : { status: 201, ...success };
  operations.push({
    path,
    method,
    response,
    query,
    body,
    access,
    ...resultStatus,
  });
}
function list(path: string, result: z.ZodType, query: z.ZodType) {
  add(path, "GET", result, undefined, query, 200, true);
}
list("/fragrances", card, c.filters);
add("/fragrances/{slug}", "GET", detail);
list("/fragrances/{slug}/reviews", r.review, r.publicReviewQuery);
add("/fragrances/{slug}/reviews", "POST", r.ownReview, r.reviewInput);
list("/me/reviews", r.ownReview, c.pageQuery);
list("/admin/reviews", r.managedReview, r.reviewQuery);
add("/admin/reviews/{id}", "PATCH", r.managedReview, r.moderation);
list("/brands", brand, c.searchQuery);
add("/brands/{slug}", "GET", brand);
list("/collections", collection, c.pageQuery);
add("/collections/{slug}", "GET", collection);
add("/facets", "GET", facets);
add("/finder", "POST", c.finderMatches, c.finderInput, none, 200);
for (const [resource, shape] of [
  ["brands", brand.extend(managed)],
  ["collections", collection.extend(managed)],
] as const) {
  const path = "/admin/" + resource;
  list(path, shape, c.referenceQuery);
  add(path, "POST", shape, c.reference);
  add(path + "/{id}", "PATCH", shape, c.referencePatch);
}
for (const resource of ["notes", "accords"]) {
  const path = "/admin/" + resource;
  list(path, term, c.searchQuery);
  add(path, "POST", term, c.term);
  add(path + "/{id}", "PATCH", term, c.term);
  add(path + "/{id}", "DELETE");
}
list("/admin/fragrances", product, c.productQuery);
add("/admin/fragrances", "POST", product, c.product, none, {
  location: "/api/v1/admin/fragrances/{id}",
});
add("/admin/fragrances/{id}", "GET", product);
add("/admin/fragrances/{id}", "PATCH", product, c.productPatch);
list("/admin/fragrances/{id}/variants", variant, c.archivedQuery);
add("/admin/fragrances/{id}/variants", "POST", variant, c.variant);
add("/admin/variants/{id}", "PATCH", variant, c.variantPatch);
list("/admin/inventory", stock, c.stockQuery);
add("/admin/inventory/{variantId}", "PATCH", stock, c.threshold);
list("/admin/inventory/{variantId}/movements", movement, c.pageQuery);
add("/admin/inventory/{variantId}/adjustments", "POST", movement, c.adjustment);

add("/me", "GET", customerProfile);
add("/cart", "GET", shop.cart);
add("/cart", "DELETE");
add("/cart/items/{variantId}", "PUT", shop.cart, shop.cartInput);
add("/cart/items/{variantId}", "DELETE", shop.cart, undefined, none, 200);
add("/cart/merge", "POST", shop.merge, undefined, none, 200);
list("/wishlist", card, c.pageQuery);
add("/wishlist/items/{fragranceId}", "PUT", undefined, undefined, none, 204);
add("/wishlist/items/{fragranceId}", "DELETE");
list("/admin/coupons", offers.coupon, offers.couponQuery);
add("/admin/coupons", "POST", offers.coupon, offers.couponInput);
add("/admin/coupons/{id}", "PATCH", offers.coupon, offers.couponPatch);
add("/checkout/quote", "POST", shop.quote, offers.quoteInput, none, 200);
add("/checkout", "POST", shop.order, shop.place, none, {
  location: "/api/v1/orders/{id}",
  replay: { header: "Idempotency-Key", key: c.id, status: 200 },
});
list("/orders", shop.summary, shop.orderQuery);
add("/orders/{id}", "GET", shop.order);
add("/admin/dashboard", "GET", shop.dashboard);
add("/admin/analytics", "GET", shop.analytics, undefined, shop.analyticsQuery);
list("/admin/customers", shop.customer, shop.customerQuery);
add("/admin/customers/{customerId}", "GET", shop.customer);
add(
  "/admin/customers/{customerId}",
  "PATCH",
  shop.customer,
  shop.customerPatch,
);
list("/admin/orders", shop.managedSummary, shop.adminOrderQuery);
add("/admin/orders/{id}", "GET", shop.managedOrder);
add(
  "/admin/orders/{id}/transitions",
  "POST",
  shop.managedOrder,
  shop.transition,
  none,
  200,
);

list("/admin/staff", staff.staff, c.pageQuery);
add("/admin/staff/{adminId}", "PATCH", staff.staff, staff.staffPatch);
list("/admin/activity", staff.activityView, staff.activityQuery);
add("/admin/activity/export", "GET", undefined, undefined, staff.exportQuery);
add("/media", "POST", mediaUpload, undefined, mediaQuery);
add("/media/{id}", "GET");
for (const method of ["PUT", "DELETE"])
  add(
    "/me/reviews/{id}/helpful",
    method,
    r.helpfulResult,
    undefined,
    none,
    200,
  );
for (const prefix of ["", "/admin"])
  add(prefix + "/orders/{id}/returns", "GET", z.array(cases.returnView));
add("/orders/{id}/returns", "POST", cases.returnView, cases.returnInput, none, {
  replay: { header: "Idempotency-Key", key: c.id, status: 200 },
});
add(
  "/me/returns/{id}/actions",
  "POST",
  cases.returnView,
  cases.buyerAction,
  none,
  200,
);
add(
  "/admin/returns/{id}/actions",
  "POST",
  cases.returnView,
  cases.staffAction,
  none,
  200,
);

export function pathField(name: string) {
  return name === "slug"
    ? c.slug
    : name === "customerId" || name === "adminId"
      ? shop.userId
      : c.id;
}

export function matchingOperations(parts: string[]) {
  return operations.filter((op) => {
    const template = op.path.slice(1).split("/");
    return (
      template.length === parts.length &&
      template.every((s, i) => s.startsWith("{") || s === parts[i])
    );
  });
}

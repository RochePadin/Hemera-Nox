import { createHash } from "node:crypto";
import {
  allowed,
  place,
  type OrderStatus,
  type Transition,
  type Quote,
  type Place,
  type Cart,
} from "../../../contracts/commerce";
import { CatalogError } from "../catalog/model";

export function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function placement(body: Place) {
  if (body.simulation === "DECLINE")
    return { status: "PAYMENT_FAILED", payment: "FAILED" } as const;
  return {
    status: body.method ? "CONFIRMED" : "PAID",
    payment: body.method === "COD" ? "UNPAID" : "PAID",
  } as const;
}

const sorted = (lines: Quote["lines"]) =>
  [...lines].sort((a, b) => a.variantId.localeCompare(b.variantId));

export function requestHash(body: Place) {
  const clean = place.parse(body);
  clean.expected.lines = sorted(clean.expected.lines);
  // Keep the original digest for orders placed before coupon support.
  return hash(
    JSON.stringify(clean, (key, value: unknown) =>
      key === "couponCode" && value === null ? undefined : value,
    ),
  );
}

export function checkLine(state: Cart["lines"][number]["state"]) {
  if (state === "UNAVAILABLE")
    throw new CatalogError(
      "ITEM_UNAVAILABLE",
      "A bottle is no longer available. Review your cart.",
    );
  if (state === "INSUFFICIENT")
    throw new CatalogError(
      "OUT_OF_STOCK",
      "There are too few bottles in stock. Review your cart.",
    );
}

type Schedule = { active: boolean; startsAt: Date; endsAt: Date };

export function couponStatus(offer: Schedule, now: Date) {
  if (!offer.active) return "Paused";
  if (now < offer.startsAt) return "Scheduled";
  return now < offer.endsAt ? "Live" : "Expired";
}

export function makeQuote(
  input: Quote["lines"],
  coupon?: (Schedule & { code: string; percentOff: number }) | null,
  now = new Date(),
): Quote {
  if (!input.length)
    throw new CatalogError("EMPTY_CART", "Your cart is empty.", 422);
  if (coupon === null || (coupon && couponStatus(coupon, now) !== "Live"))
    throw new CatalogError(
      "INVALID_COUPON",
      "This coupon is unavailable. Check the code or remove it.",
      422,
    );
  const lines = sorted(
    input.map(({ variantId, quantity, unitPrice }) => ({
      variantId,
      quantity,
      unitPrice,
    })),
  );
  const subtotal = lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
  const shipping = 15000;
  const discount = coupon
    ? Number((BigInt(subtotal) * BigInt(coupon.percentOff)) / 100n)
    : 0;
  return {
    currency: "PHP",
    subtotal,
    couponCode: coupon?.code ?? null,
    discount,
    shipping,
    total: subtotal - discount + shipping,
    lines,
  };
}

export function confirmQuote(actual: Quote, body: Place) {
  if (requestHash({ ...body, expected: actual }) !== requestHash(body))
    throw new CatalogError(
      "QUOTE_CHANGED",
      "Prices or quantities changed. Review your new total.",
    );
}

export function nextStatus(current: OrderStatus, change: Transition) {
  if (
    change.expectedStatus !== current ||
    !allowed[current].includes(change.status)
  )
    throw new CatalogError(
      "INVALID_STATE",
      "Order status changed or this transition is unavailable.",
    );
  return change.status;
}

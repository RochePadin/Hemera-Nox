import { expect, it } from "vitest";
import { address, place, transition } from "../../../contracts/commerce";
import {
  couponStatus,
  hash,
  makeQuote,
  nextStatus,
  placement,
  requestHash,
} from "./model";

const line = { variantId: crypto.randomUUID(), quantity: 2, unitPrice: 195000 };
const shipping = {
  recipient: "Demo Customer",
  mobile: "+639000000000",
  street: "1 Sample Road",
  barangay: "Poblacion",
  city: "Makati",
  province: "Metro Manila",
  postalCode: "0123",
  country: "PH",
};
it("quotes integer centavos with one shipping charge and stable line order", () => {
  const other = { ...line, variantId: crypto.randomUUID() };
  const quote = makeQuote([line, other]);
  expect(quote).toMatchObject({
    currency: "PHP",
    shipping: 15000,
    subtotal: 780000,
    total: 795000,
    discount: 0,
  });
  expect(quote.lines.map((l) => l.variantId)).toEqual(
    [line.variantId, other.variantId].sort(),
  );
  expect(() => makeQuote([])).toThrow();
  const body = place.parse({
    address: shipping,
    expected: quote,
    simulation: "APPROVE",
  });
  expect(requestHash(body)).toBe(
    requestHash({
      ...body,
      expected: { ...quote, lines: [...quote.lines].reverse() },
    }),
  );
  expect(requestHash(body)).not.toBe(
    requestHash({ ...body, simulation: "DECLINE" }),
  );
  const legacy = {
    ...body,
    expected: { ...body.expected, couponCode: undefined },
  };
  expect(requestHash(place.parse(legacy))).toBe(hash(JSON.stringify(legacy)));
  expect(requestHash(body)).toBe(requestHash(place.parse(legacy)));
  expect(place.safeParse({ ...body, cardNumber: "ignored" }).success).toBe(
    false,
  );
  expect(
    place.safeParse({ ...body, expected: { ...quote, lines: [line, line] } })
      .success,
  ).toBe(false);
  expect(
    address.safeParse({ ...shipping, mobile: "09123456789" }).success,
  ).toBe(false);
  expect(address.safeParse({ ...shipping, postalCode: 123 }).success).toBe(
    false,
  );
});
it("binds the method to an attempt and permits decline only for digital payments", () => {
  const body = place.parse({
    address: shipping,
    expected: makeQuote([line]),
    simulation: "APPROVE",
  });
  const cod = place.parse({ ...body, method: "COD" });
  expect(requestHash(body)).not.toBe(requestHash(cod));
  expect(placement(body)).toEqual({ status: "PAID", payment: "PAID" });
  expect(placement(cod)).toEqual({ status: "CONFIRMED", payment: "UNPAID" });
  for (const method of [
    "GCASH",
    "MAYA",
    "MARIBANK",
    "UNIONBANK",
    "BDO",
    "BPI",
  ]) {
    const digital = place.parse({ ...body, method });
    expect(requestHash(cod)).not.toBe(requestHash(digital));
    expect(placement(digital)).toEqual({
      status: "CONFIRMED",
      payment: "PAID",
    });
    expect(placement({ ...digital, simulation: "DECLINE" })).toEqual({
      status: "PAYMENT_FAILED",
      payment: "FAILED",
    });
  }
  for (const change of [
    { simulation: "DECLINE" },
    { method: "CARD" },
    { payment: {} },
  ])
    expect(place.safeParse({ ...cod, ...change }).success).toBe(false);
});
it("checks the half-open coupon window and floors only the subtotal discount", () => {
  const now = new Date("2026-12-01T00:00:00Z");
  const coupon = {
    code: "DAWN",
    percentOff: 25,
    active: true,
    startsAt: now,
    endsAt: new Date(now.getTime() + 1),
  };
  const lines = [{ ...line, quantity: 1, unitPrice: 19999 }];
  expect(makeQuote(lines).couponCode).toBeNull();
  expect(makeQuote(lines, coupon, now)).toMatchObject({
    couponCode: "DAWN",
    discount: 4999,
    subtotal: 19999,
    total: 30000,
  });
  expect(makeQuote(lines, { ...coupon, percentOff: 100 }, now).total).toBe(
    15000,
  );
  for (const invalid of [
    null,
    { ...coupon, active: false },
    { ...coupon, startsAt: coupon.endsAt },
    { ...coupon, endsAt: now },
  ]) {
    expect(() => makeQuote(lines, invalid, now)).toThrow(
      expect.objectContaining({ code: "INVALID_COUPON", status: 422 }),
    );
  }
});
it("matches the admin label to coupon eligibility at each server instant", () => {
  const offer = {
    code: "DAWN",
    percentOff: 10,
    startsAt: new Date("2026-12-14T09:00:00+08:00"),
    endsAt: new Date("2026-12-14T10:00:00+08:00"),
  };
  for (const [active, time, label] of [
    [true, "08:59:59.999", "Scheduled"],
    [true, "09:00:00", "Live"],
    [true, "09:59:59.999", "Live"],
    [true, "10:00:00", "Expired"],
    [false, "09:59:00", "Paused"],
    [false, "10:00:00", "Paused"],
  ] as const) {
    const now = new Date("2026-12-14T" + time + "+08:00");
    const coupon = { ...offer, active };
    expect(couponStatus(coupon, now)).toBe(label);
    const quote = () => makeQuote([line], coupon, now);
    if (label === "Live") expect(quote().discount).toBe(39000);
    else
      expect(quote).toThrow(
        expect.objectContaining({ code: "INVALID_COUPON" }),
      );
  }
});
it("requires the observed order status and tracking only on shipment", () => {
  const ship = transition.parse({
    expectedStatus: "PROCESSING",
    status: "SHIPPED",
    trackingRef: "HN-123",
  });
  expect(nextStatus("PROCESSING", ship)).toBe("SHIPPED");
  expect(() => nextStatus("PAID", ship)).toThrow();
  expect(() =>
    nextStatus("SHIPPED", { expectedStatus: "SHIPPED", status: "CANCELLED" }),
  ).toThrow();
  expect(
    transition.safeParse({ ...ship, trackingRef: undefined }).success,
  ).toBe(false);
  expect(transition.safeParse({ ...ship, status: "CANCELLED" }).success).toBe(
    false,
  );
});

import { expect, it } from "vitest";
import { allocateUnits, amountDue, withinWindow } from "./refund-math";

it("credits shipping only on the last distinct unit", () => {
  const items = [{ variantId: "a", unitPrice: 160000, quantity: 2 }];
  const empty = new Set<string>();
  for (const discount of [0, 32000, 320000]) {
    const units = allocateUnits({ items, discount });
    const first = new Set([units[0].key]),
      second = new Set([units[1].key]);
    expect(amountDue(units, empty, first, 15000)).toBe(160000 - discount / 2);
    expect(amountDue(units, first, first, 15000)).toBe(0);
    expect(amountDue(units, first, second, 15000)).toBe(175000 - discount / 2);
    expect(() =>
      amountDue(units, first, new Set(["missing"]), 15000),
    ).toThrow();
  }
});
it("breaks tied remainder by immutable variant and ordinal", () => {
  const items = ["b", "a"].map((variantId) => ({
    variantId,
    unitPrice: 101,
    quantity: 2,
  }));
  const expected = allocateUnits({ items, discount: 3 });
  expect(expected.map((u) => u.net)).toEqual([100, 100, 100, 101]);
  expect(allocateUnits({ items: items.reverse(), discount: 3 })).toEqual(
    expected,
  );
});
it("excludes the instant 168 hours after notice", () => {
  expect(withinWindow(new Date(0), new Date(604799999))).toBe(true);
  expect(withinWindow(new Date(0), new Date(604800000))).toBe(false);
});

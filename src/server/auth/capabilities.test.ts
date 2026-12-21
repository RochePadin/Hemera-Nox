import { expect, it } from "vitest";
import { can } from "../../contracts/access";
import { authActions } from "../../contracts/identity";
import { requireCapability } from "./policy";

it("rejects public promotion and unknown profiles", () => {
  expect(can(null, "overview")).toBe(false);
  expect(can("UNKNOWN", "inventory")).toBe(false);
  expect(can("CATALOG", "orders")).toBe(false);
  expect(can("OPERATIONS", "inventory")).toBe(true);
  expect(can("SUPER", "access")).toBe(true);
  expect(can("SUPER", "initialDecision")).toBe(false);
  expect(can("OPERATIONS", "initialDecision")).toBe(true);
  expect(can("OPERATIONS", "catalog")).toBe(false);
  expect(can("CATALOG", "allActivity")).toBe(false);
  expect(
    authActions.get("sign-up/email")?.safeParse({
      name: "Operator",
      email: "test@example.test",
      password: "password password",
      adminProfile: "SUPER",
    }).success,
  ).toBe(false);
  expect(() =>
    requireCapability(
      {
        id: "admin",
        email: "test@example.test",
        name: "Operator",
        role: "ADMIN",
        adminProfile: "SUPER",
        status: "SUSPENDED",
      },
      "overview",
    ),
  ).toThrow();
});

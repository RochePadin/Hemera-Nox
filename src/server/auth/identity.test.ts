import { describe, expect, it } from "vitest";
import {
  authActions,
  registration,
  passwordChange,
} from "../../contracts/identity";
import { authorize, type Actor } from "./policy";
import { GET as reference } from "../../app/api/v1/openapi.json/route";

const customer: Actor = {
  id: "1",
  name: "Demo",
  email: "demo@example.test",
  role: "CUSTOMER",
  adminProfile: null,
  status: "ACTIVE",
};
const signup = {
  name: "  Demo  ",
  email: customer.email,
  password: "a long demo password",
};

describe("identity policy", () => {
  it("documents only the public customer projection", async () => {
    const document = await reference().json();
    const operation = document.paths["/me"].get;
    expect(operation.security).toEqual([{ session: [] }]);
    const schema = operation.responses[200].content["application/json"].schema;
    expect(Object.keys(schema.properties.data.properties).sort()).toEqual([
      "email",
      "id",
      "name",
      "role",
    ]);
  });
  it("requires an active session with exactly the requested role", () => {
    expect(authorize(null, "ADMIN")).toBe(401);
    expect(authorize(customer, "CUSTOMER")).toBe(200);
    expect(authorize(customer, "ADMIN")).toBe(403);
    expect(authorize({ ...customer, role: "ADMIN" }, "CUSTOMER")).toBe(403);
    expect(authorize({ ...customer, status: "SUSPENDED" }, "CUSTOMER")).toBe(
      403,
    );
  });
  it("rejects privilege changes, extra fields and invalid credentials", () => {
    expect(registration.parse(signup).name).toBe("Demo");
    for (const field of [
      { role: "ADMIN" },
      { status: "ACTIVE" },
      { password: "short" },
      { name: "  " },
    ]) {
      expect(registration.safeParse({ ...signup, ...field }).success).toBe(
        false,
      );
    }
    expect(
      authActions.get("update-user")?.safeParse({ name: "Me", role: "ADMIN" })
        .success,
    ).toBe(false);
    expect(authActions.has("delete-user")).toBe(false);
    expect(
      passwordChange.safeParse({
        currentPassword: signup.password,
        newPassword: signup.password,
        revokeOtherSessions: false,
      }).success,
    ).toBe(false);
  });
});

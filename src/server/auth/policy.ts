import {
  can,
  type AdminProfile,
  type Capability,
} from "../../contracts/access";
import { CatalogError } from "../modules/catalog/model";

export type Actor = {
  id: string;
  name: string;
  email: string;
  adminProfile: AdminProfile | null;
  role: "ADMIN" | "CUSTOMER";
  status: "ACTIVE" | "SUSPENDED";
};

export function authorize(actor: Actor | null, role: Actor["role"]) {
  if (!actor) return 401;
  return actor.status === "ACTIVE" &&
    actor.role === role &&
    (role !== "ADMIN" || can(actor.adminProfile, "overview"))
    ? 200
    : 403;
}

export function requireCapability(actor: Actor | null, capability: Capability) {
  if (!actor) throw new CatalogError("AUTH_REQUIRED", "Please sign in.", 401);
  if (authorize(actor, "ADMIN") !== 200 || !can(actor.adminProfile, capability))
    throw new CatalogError("FORBIDDEN", "Administrator access required.", 403);
  return actor;
}

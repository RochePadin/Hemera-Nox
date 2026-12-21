import { can, type Capability } from "../../contracts/access";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { currentActor } from "./index";
import { authorize, type Actor } from "./policy";

export async function requirePage(
  role: Actor["role"],
  capability: Capability = "overview",
) {
  const actor = await currentActor(await headers());
  if (!actor || actor.status !== "ACTIVE") redirect("/sign-in");
  if (actor.role === "ADMIN" && !can(actor.adminProfile, "overview"))
    redirect("/sign-in");
  if (
    role === "ADMIN" &&
    actor.role === role &&
    !can(actor.adminProfile, capability)
  )
    redirect("/admin");
  if (authorize(actor, role) !== 200)
    redirect(actor.role === "ADMIN" ? "/admin" : "/account");
  return actor;
}

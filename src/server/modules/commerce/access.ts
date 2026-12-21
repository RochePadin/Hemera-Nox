import { db } from "../../db";
import { requireCapability, type Actor } from "../../auth/policy";
import { staffPatch } from "../../../contracts/access";
import { pageQuery } from "../../../contracts/catalog";
import { userId } from "../../../contracts/commerce";
import { CatalogError, found, page } from "../catalog/model";
import { appendActivity } from "./activity-repository";
import * as repo from "./access-repository";

export async function listStaff(actor: Actor | null, input: unknown) {
  requireCapability(actor, "access");
  const query = pageQuery.parse(input);
  return page(await repo.staffRows(db), query);
}

export async function ownStaff(actor: Actor | null) {
  const viewer = requireCapability(actor, "overview");
  return found((await repo.staffRows(db, viewer.id))[0]);
}

export async function changeStaff(
  actor: Actor | null,
  key: string,
  input: unknown,
) {
  const admin = requireCapability(actor, "access");
  const id = userId.parse(key);
  const { expectedProfile, expectedStatus, profile, status, reason } =
    staffPatch.parse(input);
  return db.transaction(async (tx) => {
    const rows = await repo.lockStaff(tx, admin.id, id);
    const live = requireCapability(
      rows.find((row) => row.id === admin.id) ?? null,
      "access",
    );
    const target = found(rows.find((row) => row.id === id));
    if (
      target.adminProfile !== expectedProfile ||
      target.status !== expectedStatus
    )
      throw new CatalogError(
        "INVALID_STATE",
        "Access changed. Refresh the staff list.",
      );
    if (profile === expectedProfile && status === expectedStatus)
      throw new CatalogError(
        "INVALID_STATE",
        "Choose a different profile or status.",
      );
    if (
      expectedProfile === "SUPER" &&
      expectedStatus === "ACTIVE" &&
      (await repo.activeSupers(tx)) <= 1
    )
      throw new CatalogError(
        "INVALID_STATE",
        "Keep at least one active Super Admin.",
      );
    await repo.assign(tx, id, profile, status);
    await appendActivity(tx, {
      actor: live,
      category: "ACCESS",
      action: "STAFF_CHANGED",
      targetId: id,
      before: { profile: expectedProfile, status: expectedStatus },
      after: { profile, status },
      reason,
      reasonCategory: reason ? "SUSPENSION" : undefined,
    });
    return found((await repo.staffRows(tx, id))[0]);
  });
}

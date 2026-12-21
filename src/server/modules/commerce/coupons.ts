import { id } from "../../../contracts/catalog";
import {
  coupon,
  couponInput,
  couponPatch,
  couponQuery,
} from "../../../contracts/coupons";
import type { Actor } from "../../auth/policy";
import { db } from "../../db";
import { CatalogError, page } from "../catalog/model";
import { requireCapability } from "../../auth/policy";
import { appendActivity } from "./activity-repository";
import { lockActor } from "./shopping-repository";
import * as repo from "./coupon-repository";

export async function listCoupons(actor: Actor | null, input: unknown) {
  requireCapability(actor, "coupons");
  const query = couponQuery.parse(input);
  return { ...page(await repo.list(query.active), query), now: new Date() };
}

export async function saveCoupon(
  actor: Actor | null,
  input: unknown,
  key?: string,
) {
  const admin = requireCapability(actor, "coupons");
  return db.transaction(async (tx) => {
    await lockActor(tx, admin);
    if (key !== undefined) {
      const patch = couponPatch.parse(input);
      const current = await repo.lockCoupon(tx, id.parse(key));
      const saved = await repo.save(
        tx,
        coupon.parse({ ...current, ...patch }),
        current.id,
      );
      await appendActivity(tx, {
        actor: admin,
        category: "COUPON",
        action: "COUPON_EDITED",
        targetId: current.id,
        before: { active: current.active, percentOff: current.percentOff },
        after: { active: saved.active, percentOff: saved.percentOff },
      });
      return saved;
    }
    const created = await repo.save(tx, couponInput.parse(input));
    if (!created)
      throw new CatalogError("DUPLICATE", "This coupon code already exists.");
    await appendActivity(tx, {
      actor: admin,
      category: "COUPON",
      action: "COUPON_CREATED",
      targetId: created.id,
      after: { active: created.active, percentOff: created.percentOff },
    });
    return created;
  });
}

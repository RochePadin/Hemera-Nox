import { db } from "../../db";
import { requireCapability, type Actor } from "../../auth/policy";
import { id } from "../../../contracts/catalog";
import * as c from "../../../contracts/commerce";
import { CatalogError } from "../catalog/model";
import type { Tx } from "../catalog/repository";
import { moveStock } from "../catalog/inventory";
import { settleTransition } from "./settlement";
import * as repo from "./order-repository";
import {
  lockActor,
  customerCart,
  lockedLines,
  remove,
} from "./shopping-repository";
import { confirmQuote, nextStatus, placement, requestHash } from "./model";
import { required, verifiedQuote } from "./shopping";

function transient(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if ("code" in error && ["40001", "40P01"].includes(String(error.code)))
    return true;
  return "cause" in error && transient(error.cause);
}
async function transaction<T>(work: (tx: Tx) => Promise<T>) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await db.transaction(work, { isolationLevel: "read committed" });
    } catch (error) {
      if (!transient(error)) throw error;
    }
  }
  throw new CatalogError(
    "TEMPORARILY_UNAVAILABLE",
    "Please retry the same request.",
    503,
  );
}
export async function placeOrder(
  actor: Actor | null,
  key: string,
  input: unknown,
) {
  const owner = required(actor);
  const attemptKey = id.parse(key);
  const body = c.place.parse(input);
  const digest = requestHash(body);
  return transaction(async (tx) => {
    await lockActor(tx, owner);
    const previous = await repo.prior(tx, owner.id, attemptKey);
    if (previous) {
      if (previous.requestHash !== digest)
        throw new CatalogError(
          "IDEMPOTENCY_CONFLICT",
          "This checkout key already belongs to another attempt.",
        );
      // Keep the payment, events and refund rows on the same side of a concurrent transition.
      await repo.lockOrder(tx, previous.id);
      return {
        order: await repo.receipt(tx, previous.id, owner),
        created: false,
      };
    }
    const cartId = await customerCart(tx, owner.id, true);
    if (!cartId)
      throw new CatalogError("EMPTY_CART", "Your cart is empty.", 422);
    const rows = await lockedLines(tx, cartId);
    const { quote, couponId } = await verifiedQuote(
      tx,
      rows,
      body.expected.couponCode,
      true,
    );
    confirmQuote(quote, body);
    const result = placement(body);
    const { orderId, items } = await repo.insertOrder(
      tx,
      owner.id,
      attemptKey,
      digest,
      body.address,
      quote,
      result,
      body.method,
      rows,
      couponId,
    );
    if (result.payment !== "FAILED") {
      await moveStock(tx, items, owner.id, "SALE");
      await remove(tx, cartId);
    }
    return { order: await repo.receipt(tx, orderId, owner), created: true };
  });
}
export async function listOrders(
  actor: Actor | null,
  query: unknown = {},
  managed = false,
) {
  const viewer = managed ? requireCapability(actor, "orders") : required(actor);
  const q = managed
    ? c.adminOrderQuery.parse(query)
    : c.orderQuery.parse(query);
  return db.transaction((tx) => repo.listReceipts(tx, viewer, q), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}
export async function readOrder(
  actor: Actor | null,
  orderId: string,
  managed = false,
) {
  const viewer = managed ? requireCapability(actor, "orders") : required(actor);
  return db.transaction((tx) => repo.receipt(tx, id.parse(orderId), viewer), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}
export async function transitionOrder(
  actor: Actor | null,
  orderId: string,
  input: unknown,
) {
  const admin = requireCapability(actor, "orders");
  const change = c.transition.parse(input);
  return transaction(async (tx) => {
    await lockActor(tx, admin);
    const current = await repo.lockOrder(tx, id.parse(orderId));
    const status = nextStatus(current.status, change);
    await settleTransition(tx, orderId, admin, change);
    await repo.recordTransition(
      tx,
      orderId,
      admin.id,
      status,
      change.trackingRef ?? current.trackingRef,
    );
    return repo.receipt(tx, orderId, admin);
  });
}

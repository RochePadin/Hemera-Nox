import { db } from "../../db";
import { requireCapability, type Actor } from "../../auth/policy";
import { id, pageQuery } from "../../../contracts/catalog";
import {
  buyerAction,
  staffAction,
  returnInput,
  type ReturnView,
  type ReturnAction,
} from "../../../contracts/returns";
import { CatalogError, found } from "../catalog/model";
import type { Tx } from "../catalog/repository";
import { required } from "./shopping";
import { lockActor, lockStock } from "./shopping-repository";
import { lockOrder, receipt, lockPayment } from "./order-repository";
import { hash } from "./model";
import {
  amountDue,
  allocateUnits,
  windowMs,
  withinWindow,
} from "./refund-math";
import { appendActivity } from "./activity-repository";
import { refund, restock } from "./settlement";
import { attachments } from "./media-repository";
import { attachMedia } from "./media";
import * as repo from "./return-repository";

const conflict = (
  message = "This case changed. Refresh to check its current state.",
): never => {
  throw new CatalogError("INVALID_STATE", message);
};
type Claim = Awaited<ReturnType<typeof repo.claims>>[number];
const unitKey = ({ variantId, unit }: Claim) => variantId + ":" + unit.ordinal;
async function view(
  tx: Tx,
  row: repo.Case,
  actor: Actor,
  now: Date,
): Promise<ReturnView> {
  const history = await repo.history(tx, row.id);
  const lines = new Map<string, ReturnView["lines"][number]>();
  for (const { variantId, unit } of await repo.claims(tx, row.orderId)) {
    if (unit.caseId !== row.id) continue;
    const line = lines.get(variantId) ?? {
      variantId,
      quantity: 0,
      damaged: 0,
      resellable: 0,
      missing: 0,
      authorized: 0,
      credited: 0,
    };
    line.quantity++;
    if (unit.condition === "RESALE") line.resellable++;
    if (unit.condition === "DAMAGED") line.damaged++;
    if (unit.condition === "MISSING") line.missing++;
    if (unit.settlement) line.credited++;
    else if (unit.authorization) line.authorized++;
    lines.set(variantId, line);
  }
  const decision = history.findLast(
    (e) => e.action === "INSPECT" || e.action === "REJECT",
  );
  const disputed =
    decision &&
    (decision.action === "REJECT" ||
      [...lines.values()].some((l) => l.missing > 0));
  const pending =
    disputed &&
    !history.some(
      (e) =>
        e.revision > decision.revision &&
        ["APPEAL", "UPHOLD", "OVERTURN"].includes(e.action),
    );
  const canAppeal = !!pending && withinWindow(decision.createdAt, now);
  const canResolve =
    row.status === "APPEALED" &&
    decision?.actorId !== actor.id &&
    actor.adminProfile === "SUPER";
  const authorized = [...lines.values()].some((l) => l.authorized > 0);
  const closed =
    (row.status === "REJECTED" || row.status === "INSPECTED") &&
    !authorized &&
    !canAppeal;
  return {
    id: row.id,
    orderId: row.orderId,
    revision: row.revision,
    status: closed ? "CLOSED" : row.status,
    reason: row.reason,
    explanation: row.explanation,
    media: await attachments(tx, { caseId: row.id }),
    lines: [...lines.values()],
    canAppeal,
    canResolve,
    appealBy: pending
      ? new Date(decision.createdAt.getTime() + windowMs).toISOString()
      : null,
    events: history.map(
      ({ action, reason, trackingRef, createdAt, amount, quantity }) => ({
        action,
        reason,
        trackingRef,
        createdAt: createdAt.toISOString(),
        amount,
        quantity,
      }),
    ),
  };
}
export async function readReturns(
  actor: Actor | null,
  orderId: string,
  managed = false,
) {
  return (await returnHistory(actor, orderId, managed)).cases;
}
export async function returnHistory(
  actor: Actor | null,
  orderId: string,
  managed = false,
) {
  const viewer = managed
    ? requireCapability(actor, "inspection")
    : required(actor);
  return db.transaction(
    async (tx) => {
      await receipt(tx, id.parse(orderId), viewer);
      const now = await repo.clock(tx);
      const results = [];
      for (const row of await repo.forOrder(tx, orderId))
        results.push(await view(tx, row, viewer, now));
      return { cases: results, now };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
export async function listReturnQueue(actor: Actor | null, query: unknown) {
  const viewer = requireCapability(actor, "inspection");
  const { page, pageSize } = pageQuery.parse(query);
  return db.transaction(
    async (tx) => {
      const { rows, total } = await repo.queue(tx, page, pageSize);
      const data = [];
      const now = await repo.clock(tx);
      for (const row of rows) data.push(await view(tx, row, viewer, now));
      return { data, total };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
export async function submitReturn(
  actor: Actor | null,
  orderId: string,
  key: string,
  input: unknown,
) {
  const owner = required(actor),
    attemptKey = id.parse(key),
    draft = returnInput.parse(input);
  const requestHash = hash(JSON.stringify([id.parse(orderId), draft]));
  return db.transaction(async (tx) => {
    await lockActor(tx, owner);
    const previous = await repo.prior(tx, owner.id, attemptKey);
    if (previous) {
      if (previous.requestHash !== requestHash)
        throw new CatalogError(
          "IDEMPOTENCY_CONFLICT",
          "This return key has already been used.",
        );
      await lockOrder(tx, previous.orderId);
      const current = await repo.get(tx, previous.id, owner.id);
      return {
        data: await view(tx, current, owner, await repo.clock(tx)),
        created: false,
      };
    }
    await lockOrder(tx, orderId);
    const order = await receipt(tx, orderId, owner),
      now = await repo.clock(tx);
    const delivery = order.events.find((e) => e.status === "DELIVERED");
    if (
      order.status !== "DELIVERED" ||
      !delivery ||
      !withinWindow(new Date(delivery.createdAt), now)
    )
      return conflict("Returns are open for seven days after delivery.");
    const claimed = new Set((await repo.claims(tx, orderId)).map(unitKey));
    const units = allocateUnits(order);
    const caseId = crypto.randomUUID(),
      selected: repo.Unit[] = [];
    for (const { variantId, quantity } of draft.lines) {
      const item = found(order.items.find((i) => i.variantId === variantId));
      const available = units
        .filter((u) => u.variantId === variantId && !claimed.has(u.key))
        .slice(0, quantity);
      if (available.length !== quantity)
        return conflict(
          "The requested quantity is no longer available for return.",
        );
      for (const { ordinal } of available)
        selected.push({
          caseId,
          orderItemId: item.id,
          ordinal,
          condition: null,
          authorization: null,
          settlement: null,
        });
    }
    await repo.create(
      tx,
      {
        id: caseId,
        orderId,
        customerId: owner.id,
        attemptKey,
        requestHash,
        reason: draft.reason,
        explanation: draft.explanation,
        createdAt: now,
      },
      selected,
    );
    await repo.record(
      tx,
      {
        caseId,
        actorId: owner.id,
        revision: 1,
        action: "SUBMIT",
        createdAt: now,
      },
      "SUBMITTED",
    );
    await attachMedia(tx, owner.id, draft.mediaIds ?? [], { caseId });
    return {
      data: await view(tx, await repo.get(tx, caseId), owner, now),
      created: true,
    };
  });
}
export async function openReturn(
  actor: Actor,
  orderId: string,
  key: string,
  input: unknown,
) {
  return (await submitReturn(actor, orderId, key, input)).data;
}

async function inspect(
  tx: Tx,
  actor: Actor,
  units: Claim[],
  eventId: string,
  input: Extract<ReturnAction, { action: "INSPECT" }>,
) {
  if (input.lines.length !== new Set(units.map((u) => u.variantId)).size)
    return conflict("Inspect every return line.");
  if (input.lines.some((l) => l.missing > 0)) {
    requireCapability(actor, "initialDecision");
    if (!input.reason)
      throw new CatalogError("VALIDATION_ERROR", "Explain the shortfall.", 422);
  }
  await lockStock(
    tx,
    units.map((u) => u.variantId),
  );
  for (const line of input.lines) {
    const { variantId, resellable, damaged, missing } = line;
    const rows = units.filter((u) => u.variantId === variantId);
    if (!rows.length || rows.length !== resellable + damaged + missing)
      return conflict("Inspection counts must match the approved quantity.");
    const orderItemId = rows[0].unit.orderItemId;
    const inspectionId = crypto.randomUUID();
    await restock(
      tx,
      { id: inspectionId, orderItemId, variantId, resellable, damaged },
      actor.id,
    );
    if (resellable)
      await appendActivity(tx, {
        actor,
        category: "INVENTORY",
        action: "RETURN_TO_STOCK",
        targetId: inspectionId,
        after: { delta: resellable },
      });
    for (const [i, { unit }] of rows.entries()) {
      const condition =
        i < resellable
          ? "RESALE"
          : i < resellable + damaged
            ? "DAMAGED"
            : "MISSING";
      await repo.updateUnit(tx, unit, {
        condition,
        authorization: condition === "MISSING" ? null : eventId,
      });
    }
  }
}
export async function actOnReturn(
  actor: Actor | null,
  caseId: string,
  input: unknown,
) {
  const staff = actor?.role === "ADMIN";
  const viewer = staff
    ? requireCapability(actor, "inspection")
    : required(actor);
  const draft = staff ? staffAction.parse(input) : buyerAction.parse(input);
  const { action, expectedRevision } = draft;
  return db.transaction(async (tx) => {
    await lockActor(tx, viewer);
    const seed = await repo.get(
      tx,
      id.parse(caseId),
      staff ? undefined : viewer.id,
    );
    await lockOrder(tx, seed.orderId);
    await lockPayment(tx, seed.orderId);
    const row = await repo.get(tx, caseId);
    if (row.revision !== expectedRevision) return conflict();
    const now = await repo.clock(tx);
    const current = await view(tx, row, viewer, now);
    const all = await repo.claims(tx, row.orderId),
      units = all.filter((c) => c.unit.caseId === caseId);
    const shortage = units.some((c) => c.unit.condition === "MISSING");
    const pending = units.filter(
      (c) => c.unit.authorization && !c.unit.settlement,
    );
    const eventId = crypto.randomUUID();
    let status = current.status,
      amount: number | null = null;
    const reason = "reason" in draft ? draft.reason : undefined;
    switch (action) {
      case "APPROVE":
      case "REJECT":
        requireCapability(viewer, "initialDecision");
        if (status !== "SUBMITTED") return conflict();
        status = action === "APPROVE" ? "APPROVED" : "REJECTED";
        break;
      case "APPEAL":
        if (!current.canAppeal)
          return conflict("No decision is open for appeal.");
        status = "APPEALED";
        break;
      case "UPHOLD":
      case "OVERTURN":
        requireCapability(viewer, "appeals");
        if (status !== "APPEALED") return conflict();
        if (!current.canResolve)
          throw new CatalogError(
            "FORBIDDEN",
            "Another Super Admin must decide this appeal.",
            403,
          );
        status = shortage
          ? "INSPECTED"
          : action === "OVERTURN"
            ? "APPROVED"
            : "CLOSED";
        break;
      case "SHIP":
        if (status !== "APPROVED") return conflict();
        status = "SHIPPED";
        break;
      case "RECEIVE":
        if (status !== "SHIPPED") return conflict();
        status = "RECEIVED";
        break;
      case "INSPECT":
        if (status !== "RECEIVED") return conflict();
        status = "INSPECTED";
        break;
      case "REFUND": {
        if (!pending.length || !reason)
          return conflict("There are no authorized units awaiting settlement.");
        const order = await receipt(tx, row.orderId, viewer);
        amount = amountDue(
          allocateUnits(order),
          new Set(all.filter((c) => c.unit.settlement).map(unitKey)),
          new Set(pending.map(unitKey)),
          order.shipping,
        );
        if (amount > 0)
          await refund(tx, {
            orderId: row.orderId,
            actorId: viewer.id,
            sourceId: eventId,
            reason,
            amount,
          });
        break;
      }
    }
    await repo.record(
      tx,
      {
        id: eventId,
        caseId,
        actorId: viewer.id,
        revision: row.revision + 1,
        action,
        reason,
        trackingRef: "trackingRef" in draft ? draft.trackingRef : null,
        createdAt: now,
        amount,
        quantity: action === "REFUND" ? pending.length : null,
      },
      status,
    );
    if (draft.action === "INSPECT")
      await inspect(tx, viewer, units, eventId, draft);
    if (action === "OVERTURN" && shortage)
      for (const { unit } of units)
        if (unit.condition === "MISSING")
          await repo.updateUnit(tx, unit, { authorization: eventId });
    if (action === "REFUND")
      for (const { unit } of pending)
        await repo.updateUnit(tx, unit, { settlement: eventId });
    const updated = await view(tx, await repo.get(tx, caseId), viewer, now);
    if (staff)
      await appendActivity(tx, {
        actor: viewer,
        category:
          action === "REFUND"
            ? "REFUND"
            : action === "INSPECT"
              ? "INSPECTION"
              : action === "UPHOLD" || action === "OVERTURN"
                ? "DISPUTE"
                : "RETURN",
        action: "RETURN_" + action,
        targetId: caseId,
        before: { status: row.status },
        after: {
          status: updated.status,
          ...(amount === null ? {} : { amount, quantity: pending.length }),
        },
        reason,
        reasonCategory: reason ? action : undefined,
      });
    return updated;
  });
}

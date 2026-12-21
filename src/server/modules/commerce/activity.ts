import { type z } from "zod";
import {
  activityQuery,
  can,
  exportQuery,
  type ActivityView,
} from "../../../contracts/access";
import { db } from "../../db";
import { requireCapability, type Actor } from "../../auth/policy";
import { page } from "../catalog/model";
import { lockActor } from "./shopping-repository";
import { findEvents } from "./activity-repository";

function scoped(actor: Actor, query: z.infer<typeof exportQuery>) {
  return db.transaction(async (tx) => {
    await lockActor(tx, actor);
    const rows = await findEvents(
      tx,
      can(actor.adminProfile, "allActivity") ? undefined : actor.id,
      query,
    );
    return rows.map((row) => ({
      ...row,
      occurredAt: row.occurredAt.toISOString(),
    }));
  });
}
export async function activity(actor: Actor | null, input: unknown) {
  const viewer = requireCapability(actor, "ownActivity");
  const query = activityQuery.parse(input);
  return page(await scoped(viewer, query), query);
}

const columns = [
  "id",
  "occurredAt",
  "source",
  "actorId",
  "name",
  "profile",
  "category",
  "action",
  "targetId",
  "before",
  "after",
  "reasonCategory",
] as const;
function cell(value: ActivityView[keyof ActivityView]) {
  const text =
    typeof value === "string"
      ? value
      : value === null
        ? ""
        : JSON.stringify(value);
  return (
    '"' +
    (/^\s*[=+@-]|^[\t\r\n]/.test(text) ? "'" : "") +
    text.replaceAll('"', '""') +
    '"'
  );
}
export async function exportActivity(actor: Actor | null, input: unknown) {
  const viewer = requireCapability(actor, "ownActivity");
  const rows = await scoped(viewer, exportQuery.parse(input));
  return (
    [
      columns.join(","),
      ...rows.map((row) => columns.map((key) => cell(row[key])).join(",")),
    ].join("\r\n") + "\r\n"
  );
}

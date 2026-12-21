import { and, desc, eq, gte, lt, getTableColumns, or, sql } from "drizzle-orm";
import type { z } from "zod";
import {
  activityView,
  type ActivityView,
  type exportQuery,
} from "../../../contracts/access";
import { adminActivity as event, activityReason, user } from "../../db/schema";
import type { Actor } from "../../auth/policy";
import type { Tx } from "../catalog/repository";

type ActivityInput = Pick<ActivityView, "category" | "action" | "targetId"> &
  Partial<
    Pick<ActivityView, "before" | "after" | "source" | "reasonCategory">
  > & {
    actor: Actor;
    reason?: string;
    occurredAt?: Date;
  };

const entry = activityView.omit({ name: true, occurredAt: true });
export async function appendActivity(
  tx: Tx,
  { actor, reason, occurredAt, ...input }: ActivityInput,
) {
  const row = entry.parse({
    id: crypto.randomUUID(),
    actorId: actor.id,
    profile: actor.adminProfile,
    before: null,
    after: null,
    source: "OPERATOR",
    ...input,
    reasonCategory: input.reasonCategory ?? null,
  });
  await tx.insert(event).values({ ...row, occurredAt });
  if (reason)
    await tx.insert(activityReason).values({ eventId: row.id, reason });
}

const midnight = (date: string) => new Date(date + "T00:00:00+08:00");
export function findEvents(
  tx: Tx,
  owner: string | undefined,
  query: z.infer<typeof exportQuery>,
) {
  const { q, actorId, category, action, from, to } = query;
  return tx
    .select({ ...getTableColumns(event), name: user.name })
    .from(event)
    .innerJoin(user, eq(user.id, event.actorId))
    .where(
      and(
        owner ? eq(event.actorId, owner) : undefined,
        actorId ? eq(event.actorId, actorId) : undefined,
        category ? eq(event.category, category) : undefined,
        action ? eq(event.action, action) : undefined,
        from ? gte(event.occurredAt, midnight(from)) : undefined,
        to
          ? lt(event.occurredAt, new Date(midnight(to).getTime() + 86400000))
          : undefined,
        q
          ? or(
              ...[
                user.name,
                event.actorId,
                event.targetId,
                event.action,
                event.category,
              ].map((column) => sql`strpos(lower(${column}), lower(${q})) > 0`),
            )
          : undefined,
      ),
    )
    .orderBy(desc(event.occurredAt), desc(event.id));
}

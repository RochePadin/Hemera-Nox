import Link from "next/link";
import { activityQuery, category, can } from "@/contracts/access";
import { requirePage } from "@/server/auth/page";
import { activity } from "@/server/modules/commerce/activity";
import type { ListProps } from "@/features/commerce/orders";
import { Pages, statusLabel } from "@/features/commerce/shared";

export const metadata = { title: "Activity log" };

export default async function ActivityPage({ searchParams }: ListProps) {
  const actor = await requirePage("ADMIN", "ownActivity");
  const all = can(actor.adminProfile, "allActivity");
  const params = await searchParams;
  const { page, ...rest } = params;
  const filters: Record<string, string> = {};
  for (const [name, value] of Object.entries(rest)) {
    if (typeof value === "string" && value.trim()) filters[name] = value.trim();
  }
  const query = { ...filters, page };
  const result =
    activityQuery.safeParse(query).success &&
    !Object.values(params).some(Array.isArray)
      ? await activity(actor, query)
      : null;
  return (
    <article className="catalog">
      <h1>Activity log</h1>
      <p>
        {all ? "All administrators" : "Your activity"} · Dates include the full
        day in Manila.
      </p>
      <form className="filters">
        <label>
          Search
          <input
            type="search"
            name="q"
            defaultValue={filters.q}
            maxLength={100}
          />
        </label>
        {all && (
          <label>
            Administrator ID
            <input
              name="actorId"
              defaultValue={filters.actorId}
              maxLength={128}
            />
          </label>
        )}
        <label>
          Category
          <select name="category" defaultValue={filters.category}>
            <option value="">All categories</option>
            {category.options.map((item) => (
              <option key={item} value={item}>
                {statusLabel(item)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Action code
          <input
            name="action"
            defaultValue={filters.action}
            maxLength={64}
            placeholder="LOGIN"
          />
        </label>
        <label>
          From
          <input type="date" name="from" defaultValue={filters.from} />
        </label>
        <label>
          Through
          <input type="date" name="to" defaultValue={filters.to} />
        </label>
        <button className="primary">Apply filters</button>
        <Link href="/admin/activity">Reset</Link>
        {result && (
          <a
            download
            href={
              "/api/v1/admin/activity/export?" + new URLSearchParams(filters)
            }
          >
            Download CSV
          </a>
        )}
      </form>
      {!result && (
        <p role="alert">
          Check the dates and filters. Use uppercase action codes.
        </p>
      )}
      {result && !result.data.length && <p>No matching activity.</p>}
      {result?.data.map((event) => (
        <section key={event.id} className="admin-record">
          <p className="text-silver text-sm">
            {new Date(event.occurredAt).toLocaleString("en-PH", {
              timeZone: "Asia/Manila",
            })}{" "}
            PHT · {statusLabel(event.category)} · {statusLabel(event.source)}
          </p>
          <h2>{statusLabel(event.action)}</h2>
          <p>
            {event.name} · {statusLabel(event.profile)} Admin · {event.actorId}
          </p>
          <p className="text-silver text-sm">
            {event.action} · Target {event.targetId}
            {event.reasonCategory && " · " + statusLabel(event.reasonCategory)}
          </p>
          {(["before", "after"] as const).map((key) => {
            const values = event[key];
            return (
              values && (
                <p key={key}>
                  {statusLabel(key)} &middot;{" "}
                  {Object.entries(values)
                    .map(([name, value]) => name + " " + String(value))
                    .join(", ")}
                </p>
              )
            );
          })}
        </section>
      ))}
      {result && <Pages meta={result.meta} filters={filters} />}
    </article>
  );
}

import { z } from "zod";
import { Settings } from "@/features/auth/forms";
import { Icon } from "@/components/icon";
import { OrderRow, type ListProps } from "@/features/commerce/orders";
import { listOrders } from "@/server/modules/commerce/orders";
import { can } from "@/contracts/access";
import { ownStaff } from "@/server/modules/commerce/access";
import { statusLabel } from "@/features/commerce/shared";
import { stockOverview } from "@/server/modules/catalog/service";
import Link from "next/link";
import { requirePage } from "@/server/auth/page";
import {
  dashboard,
  salesReport,
  demoHistory,
} from "@/server/modules/commerce/admin";
import { analyticsQuery } from "@/contracts/commerce";
import { pesos } from "@/contracts/catalog";

export const metadata = { title: "Administration" };

const day = 86_400_000;
const dateLabel = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeZone: "Asia/Manila",
});

export default async function Admin({ searchParams }: ListProps) {
  const actor = await requirePage("ADMIN");
  const params = await searchParams;
  const lifetime = params.from === undefined && params.to === undefined;
  const from = z.iso.date().safeParse(params.from).data;
  const to = z.iso.date().safeParse(params.to).data;
  // Both calendar dates are inclusive in Manila, even for operators abroad.
  const range =
    from && to
      ? analyticsQuery.safeParse({
          from: new Date(from + "T00:00:00+08:00").toISOString(),
          to: new Date(Date.parse(to + "T00:00:00+08:00") + day).toISOString(),
        }).data
      : undefined;
  const now = new Date();
  const daysAgo = (days: number) =>
    new Date(now.getTime() + 8 * 3600000 - days * day)
      .toISOString()
      .slice(0, 10);
  const today = daysAgo(0);
  const [stats, recent, catalog, staff, demo] = await Promise.all([
    lifetime ? dashboard(actor) : range ? salesReport(actor, range) : null,
    can(actor.adminProfile, "orders")
      ? listOrders(actor, { pageSize: "4" }, true)
      : null,
    stockOverview(actor),
    ownStaff(actor),
    demoHistory(actor),
  ]);

  const low = catalog.inventory
    .filter((row) => row.low && !row.archived)
    .sort((a, b) => a.onHand - b.onHand || a.sku.localeCompare(b.sku));
  return (
    <article className="catalog">
      {demo && (
        <p className="text-sand text-sm mb-4">
          Totals include fictional demo orders imported for{" "}
          {dateLabel.format(demo.anchor)}. The activity log marks generated
          events as Demo.
        </p>
      )}
      <section aria-label="Sales report">
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <h1>House overview</h1>
          <nav aria-label="Sales period" className="periods">
            <Link href="/admin" aria-current={lifetime ? "page" : undefined}>
              All time
            </Link>
            {[1, 7, 30].map((days) => {
              const start = daysAgo(days - 1);
              return (
                <Link
                  key={days}
                  href={{
                    pathname: "/admin",
                    query: { from: start, to: today },
                  }}
                  aria-current={
                    from === start && to === today ? "page" : undefined
                  }
                >
                  {days === 1 ? "Today" : days + " days"}
                </Link>
              );
            })}
          </nav>
        </div>
        <details
          key={JSON.stringify([from, to, lifetime])}
          open={!stats}
          className="sales-dates"
        >
          <summary>
            <Icon name="calendar" size={17} />
            {range
              ? dateLabel.formatRange(
                  new Date(range.from),
                  new Date(Date.parse(range.to) - 1),
                )
              : "Custom dates"}
            <span className="text-silver">· Manila</span>
          </summary>
          <form action="/admin" className="filters">
            <label>
              From
              <input name="from" type="date" required defaultValue={from} />
            </label>
            <label>
              Through
              <input name="to" type="date" required defaultValue={to} />
            </label>
            <button className="primary">Apply dates</button>
          </form>
        </details>
        {!stats && (
          <p role="alert" className="mb-6">
            Choose valid dates in order, up to 366 days including both dates.
          </p>
        )}
        {stats && (
          <dl className="metrics">
            <div>
              <dt>Paid revenue</dt>
              <dd>{pesos(stats.paidRevenue)}</dd>
            </div>
            <div>
              <dt>All orders</dt>
              <dd>{stats.orderCount}</dd>
            </div>
            <div>
              <dt>Paid orders</dt>
              <dd>{stats.paidCount}</dd>
            </div>
            <div>
              <dt>Paid share</dt>
              <dd className="flex items-center gap-2">
                {stats.orderCount ? (
                  <>
                    <svg
                      width="26"
                      height="26"
                      viewBox="0 0 24 24"
                      fill="none"
                      strokeWidth="3"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="12" r="10" stroke="#565869" />
                      <circle
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="var(--color-sand)"
                        transform="rotate(-90 12 12)"
                        pathLength={stats.orderCount}
                        strokeDasharray={`${stats.paidCount} ${stats.orderCount}`}
                      />
                    </svg>
                    {(stats.paidCount / stats.orderCount).toLocaleString(
                      "en-PH",
                      { style: "percent", maximumFractionDigits: 1 },
                    )}
                  </>
                ) : (
                  "—"
                )}
              </dd>
            </div>
          </dl>
        )}
        {stats?.orderCount === 0 && (
          <p className="mb-6 text-silver">No orders in this period.</p>
        )}
      </section>
      <p className="text-sm text-silver mb-6">
        All attempts count on the date the order was placed. Paid revenue is the
        amount collected less refunds, including delivery. An order counts as
        paid when the collected amount exceeds refunds.
      </p>
      <div className="overview">
        {recent && (
          <section>
            <Link className="area-link" href="/admin/orders">
              <h2>Recent orders</h2>
              {!lifetime && (
                <span className="ml-auto mr-3 text-sm text-silver">
                  All dates
                </span>
              )}
              <Icon name="next" />
            </Link>
            {recent.data.map((order) => (
              <OrderRow
                key={order.id}
                order={order}
                managed
                demo={demo?.orders.includes(order.id)}
              />
            ))}
            {!recent.data.length && <p className="lead">No orders yet.</p>}
          </section>
        )}
        <section>
          <Link className="area-link" href="/admin/catalog?section=inventory">
            <h2>Low stock</h2>
            <span className="ml-auto mr-3 text-sm text-sand">
              {low.length} {low.length === 1 ? "SKU" : "SKUs"}
            </span>
            <Icon name="next" />
          </Link>
          {low.slice(0, 5).map((row) => (
            <Link
              className="entry"
              key={row.variantId}
              href={
                "/admin/catalog?section=inventory&id=" + row.variantId + "#edit"
              }
            >
              <span>{row.sku}</span>
              <strong>{row.onHand} left</strong>
            </Link>
          ))}
          {!low.length && <p className="lead">No low stock alerts.</p>}
        </section>
      </div>
      <p className="wrap-anywhere">
        {staff.name} &middot; {statusLabel(staff.profile ?? "Unassigned")} Admin
        &middot; {statusLabel(staff.status)}
      </p>
      <p className="mb-3 text-sm text-silver">
        Last sign-in &middot;{" "}
        {staff.lastLoginAt
          ? new Date(staff.lastLoginAt).toLocaleString("en-PH", {
              timeZone: "Asia/Manila",
            }) + " PHT"
          : "No recorded login"}
      </p>
      <details className="max-w-md">
        <summary>Administrator settings</summary>
        <p className="mt-4 wrap-anywhere">{actor.email}</p>
        <Settings name={actor.name} />
      </details>
    </article>
  );
}

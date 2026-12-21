import { Icon } from "@/components/icon";
import Link from "next/link";
import { notFound } from "next/navigation";
import { id, pesos } from "@/contracts/catalog";
import {
  adminOrderQuery,
  orderQuery,
  orderStatuses,
  paymentLabels,
  type Summary,
} from "@/contracts/commerce";
import { requirePage } from "@/server/auth/page";
import { CatalogError } from "@/server/modules/catalog/model";
import { receiptFragrances } from "@/server/modules/catalog/service";
import { demoHistory } from "@/server/modules/commerce/admin";
import { listOrders, readOrder } from "@/server/modules/commerce/orders";
import { ChangeStatus } from "./operations";
import { ReturnPanel } from "./returns";
import { Pages, Totals, statusLabel } from "./shared";

const date = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  dateStyle: "medium",
  timeStyle: "short",
});

export async function recordOr404<T>(record: Promise<T>) {
  try {
    return await record;
  } catch (error) {
    if (error instanceof CatalogError && error.status === 404) notFound();
    throw error;
  }
}

export type ListProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
export type DetailProps = { params: Promise<{ id: string }> };

export function OrderRow({
  order: o,
  demo = false,
  managed,
}: {
  order: Summary;
  demo?: boolean;
  managed: boolean;
}) {
  return (
    <Link
      className="entry order-row"
      href={(managed ? "/admin" : "/account") + "/orders/" + o.id}
    >
      <div>
        <h2>Order № {o.id.slice(0, 8).toUpperCase()}</h2>
        <small>
          {date.format(new Date(o.createdAt))} PHT {demo && " / Demo"}
        </small>
      </div>
      <div>
        <p>{statusLabel(o.status)}</p>
        <small>Payment · {statusLabel(o.payment.status)}</small>
      </div>
      <strong>
        {pesos(o.total)} <Icon name="next" size={16} />
      </strong>
    </Link>
  );
}

export async function Orders({
  searchParams,
  managed = false,
}: ListProps & { managed?: boolean }) {
  const actor = managed
    ? await requirePage("ADMIN", "orders")
    : await requirePage("CUSTOMER");
  const { page, status, customerId } = await searchParams;
  const query = {
    page,
    ...(status ? { status } : {}),
    ...(managed && customerId ? { customerId } : {}),
  };
  if (!(managed ? adminOrderQuery : orderQuery).safeParse(query).success)
    notFound();
  const { data, meta } = await listOrders(actor, query, managed);
  const demo = managed ? await demoHistory(actor) : null;
  const base = managed ? "/admin" : "/account";
  const filters: Record<string, string> = {};
  if (typeof query.status === "string") filters.status = query.status;
  if (typeof query.customerId === "string")
    filters.customerId = query.customerId;
  return (
    <article className="catalog">
      {!managed && (
        <Link className="return-link" href={base}>
          <Icon name="back" size={18} /> My account
        </Link>
      )}
      <h1>{managed ? "Orders" : "Order history"}</h1>
      {filters.customerId && (
        <Link
          className="underline"
          href={"/admin/customers/" + encodeURIComponent(filters.customerId)}
        >
          View customer
        </Link>
      )}
      <form className="filters">
        {filters.customerId && (
          <input type="hidden" name="customerId" value={filters.customerId} />
        )}
        <label>
          Status
          <select name="status" defaultValue={filters.status ?? ""}>
            <option value="">All orders</option>
            {orderStatuses.map((s) => (
              <option key={s} value={s}>
                {statusLabel(s)}
              </option>
            ))}
          </select>
        </label>
        <button className="primary">
          <Icon name="filter" size={17} />
          Filter orders
        </button>
        <Link href={base + "/orders"}>Reset</Link>
      </form>
      {!data.length && <p className="lead">No orders to show here.</p>}
      {data.map((o) => (
        <OrderRow
          key={o.id}
          order={o}
          managed={managed}
          demo={demo?.orders.includes(o.id)}
        />
      ))}
      <Pages meta={meta} filters={filters} />
    </article>
  );
}

export async function Receipt({
  params,
  managed = false,
}: DetailProps & { managed?: boolean }) {
  const actor = managed
    ? await requirePage("ADMIN", "orders")
    : await requirePage("CUSTOMER");
  const key = (await params).id;
  if (!id.safeParse(key).success) notFound();
  const o = await recordOr404(readOrder(actor, key, managed));
  const reviewLinks =
    !managed && o.status === "DELIVERED"
      ? await receiptFragrances(o.items)
      : null;
  const demo = managed ? await demoHistory(actor) : null;
  const a = o.address;
  const payment = o.payment;
  const paid = payment.collectedAt ? payment.amount : 0;
  const refunded = o.refunds.reduce((sum, row) => sum + row.amount, 0);
  return (
    <article className="catalog">
      <Link
        className="return-link"
        href={managed ? "/admin/orders" : "/account/orders"}
      >
        <Icon name="back" size={18} /> Orders
      </Link>
      <h1>Order № {o.id.slice(0, 8).toUpperCase()}</h1>
      {demo?.orders.includes(o.id) && <p className="text-sand">Demo order</p>}
      <details className="order-reference">
        <summary>Full order ID</summary>
        {o.id}
      </details>
      <div className="ledger">
        <div>
          <h2>{statusLabel(o.status)}</h2>
          {o.status === "PAYMENT_FAILED" && !managed && (
            <p className="lead">
              Your simulated payment was declined. Your cart is unchanged.{" "}
              <Link className="underline" href="/cart">
                Return to cart
              </Link>
            </p>
          )}
          {o.items.map((item) => (
            <div className="entry" key={item.variantId}>
              <div>
                <p className="descriptor">
                  {item.brandName} · {item.sku}
                </p>
                <h2>{item.fragranceName}</h2>
                <p>
                  {item.sizeMl} ml · {item.concentration} · {item.quantity} ×{" "}
                  {pesos(item.unitPrice)}
                </p>
                {reviewLinks?.has(item.variantId) && (
                  <Link
                    className="inline-flex items-center gap-2 py-2 text-sm text-sand underline"
                    href={
                      "/fragrances/" +
                      reviewLinks.get(item.variantId) +
                      "#reviews"
                    }
                  >
                    <Icon name="rating" size={17} /> Review fragrance
                  </Link>
                )}
              </div>
              <strong>{pesos(item.lineTotal)}</strong>
            </div>
          ))}
          <Totals value={o} />
          <section className="paper">
            <h2>Simulated payment</h2>
            <p>
              {payment.method
                ? paymentLabels[payment.method]
                : "Generic simulation"}{" "}
              · <strong>{statusLabel(payment.status)}</strong>
            </p>
            <p className="order-reference">
              Payment reference · {payment.reference}
              <br />
              {date.format(new Date(payment.createdAt))} PHT
            </p>
            {payment.collectedAt && (
              <p>
                Collected {pesos(paid)} ·{" "}
                {date.format(new Date(payment.collectedAt))} PHT
              </p>
            )}
            {o.refunds.map((row) => (
              <p key={row.reference} className="order-reference">
                Refunded {pesos(row.amount)} ·{" "}
                {date.format(new Date(row.createdAt))} PHT
                <br />
                Refund reference · {row.reference}
              </p>
            ))}
            {payment.status === "UNPAID" ? (
              <strong>Due on delivery · {pesos(payment.amount)}</strong>
            ) : (
              <strong>Net paid · {pesos(paid - refunded)}</strong>
            )}
          </section>
          {managed && (
            <ChangeStatus
              key={o.status}
              id={o.id}
              status={o.status}
              prepaid={!!payment.collectedAt}
              items={o.items}
            />
          )}
        </div>
        <aside className="paper">
          <h2>Order timeline</h2>
          <ol className="history">
            {o.events.map((e) => (
              <li key={e.sequence}>
                {statusLabel(e.status)}
                {e.trackingRef && e.status === "SHIPPED" && (
                  <p>Tracking · {e.trackingRef}</p>
                )}
                <small>{date.format(new Date(e.createdAt))} PHT</small>
              </li>
            ))}
          </ol>
          <h2>Delivery details</h2>
          <address className="not-italic">
            {a.recipient}
            <br />
            {a.street}, {a.barangay}
            <br />
            {a.city}, {a.province} {a.postalCode}
            <br />
            Philippines · {a.mobile}
          </address>
          {managed && o.customerId && (
            <Link
              className="underline"
              href={"/admin/customers/" + encodeURIComponent(o.customerId)}
            >
              View customer
            </Link>
          )}
        </aside>
      </div>
      {o.status === "DELIVERED" && <ReturnPanel order={o} actor={actor} />}
    </article>
  );
}

import { Icon } from "@/components/icon";
import Link from "next/link";
import { notFound } from "next/navigation";
import { customerQuery, customerStatus } from "@/contracts/commerce";
import { Pages, statusLabel } from "@/features/commerce/shared";
import type { ListProps } from "@/features/commerce/orders";
import { requirePage } from "@/server/auth/page";
import { customers } from "@/server/modules/commerce/admin";

export const metadata = { title: "Customers" };
export default async function Customers({ searchParams }: ListProps) {
  const actor = await requirePage("ADMIN", "customers");
  const { page, status, q } = await searchParams;
  const query = {
    page,
    status: status || undefined,
    q: typeof q === "string" ? q.trim() || undefined : q,
  };
  const parsed = customerQuery.safeParse(query);
  if (!parsed.success) notFound();
  const { data, meta } = await customers(actor, query);
  const filters = { q: parsed.data.q ?? "", status: parsed.data.status ?? "" };
  return (
    <article className="catalog">
      <h1>Customers</h1>
      <form className="filters">
        <label>
          Name or email
          <input
            type="search"
            name="q"
            maxLength={100}
            defaultValue={filters.q}
          />
        </label>
        <label>
          Access
          <select name="status" defaultValue={filters.status}>
            <option value="">All customers</option>
            {customerStatus.options.map((s) => (
              <option key={s} value={s}>
                {statusLabel(s)}
              </option>
            ))}
          </select>
        </label>
        <button
          className="primary"
          title="Search customers"
          aria-label="Search customers"
        >
          <Icon name="search" size={18} />
        </button>
        <Link href="/admin/customers">Reset</Link>
      </form>
      {!data.length && <p className="lead">No matching customers.</p>}
      {data.map((c) => (
        <Link
          className="entry"
          key={c.id}
          href={"/admin/customers/" + encodeURIComponent(c.id)}
        >
          <div>
            <h2>{c.name}</h2>
            <p>{c.email}</p>
          </div>
          <span className="inline-flex gap-3 items-center">
            {statusLabel(c.status)} <Icon name="next" size={17} />
          </span>
        </Link>
      ))}
      <Pages meta={meta} filters={filters} />
    </article>
  );
}

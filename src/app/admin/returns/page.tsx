import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage } from "@/server/auth/page";
import { listReturnQueue } from "@/server/modules/commerce/returns";
import { pageQuery } from "@/contracts/catalog";
import { Pages, statusLabel } from "@/features/commerce/shared";
import type { ListProps } from "@/features/commerce/orders";
export const metadata = { title: "Returns" };
export default async function Returns({ searchParams }: ListProps) {
  const actor = await requirePage("ADMIN", "inspection");
  const raw = await searchParams;
  const result = pageQuery.safeParse(raw);
  if (!result.success) notFound();
  const { page, pageSize } = result.data;
  const { data, total } = await listReturnQueue(actor, raw);
  return (
    <article className="catalog">
      <h1>Returns</h1>
      {!data.length && <p>No returns yet.</p>}
      {data.map((c) => (
        <Link
          className="entry order-row"
          href={"/admin/orders/" + c.orderId}
          key={c.id}
        >
          <div>
            <h2>Return {c.id.slice(0, 8).toUpperCase()}</h2>
            <small>Order {c.orderId.slice(0, 8).toUpperCase()}</small>
          </div>
          <p>{statusLabel(c.status)}</p>
          <p>{c.lines.reduce((n, l) => n + l.quantity, 0)} units</p>
        </Link>
      ))}
      <Pages
        meta={{ page, totalPages: Math.ceil(total / pageSize) }}
        filters={{}}
      />
    </article>
  );
}

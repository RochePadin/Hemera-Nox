import { Icon } from "@/components/icon";
import Link from "next/link";
import { notFound } from "next/navigation";
import { userId } from "@/contracts/commerce";
import { recordOr404, type DetailProps } from "@/features/commerce/orders";
import { CustomerAccess } from "@/features/commerce/operations";
import { statusLabel } from "@/features/commerce/shared";
import { requirePage } from "@/server/auth/page";
import { getCustomer } from "@/server/modules/commerce/admin";

export const metadata = { title: "Customer details" };
export default async function Customer({ params }: DetailProps) {
  const actor = await requirePage("ADMIN", "customers");
  const { id } = await params;
  if (!userId.safeParse(id).success) notFound();
  const person = await recordOr404(getCustomer(actor, id));
  return (
    <article className="catalog">
      <Link className="return-link" href="/admin/customers">
        <Icon name="back" size={18} />
        Customers
      </Link>
      <h1>{person.name}</h1>
      <p>{person.email}</p>
      <p className="lead">
        {statusLabel(person.status)} · Joined{" "}
        {new Date(person.createdAt).toLocaleDateString("en-PH", {
          dateStyle: "long",
          timeZone: "Asia/Manila",
        })}
      </p>
      <Link
        className="primary"
        href={{ pathname: "/admin/orders", query: { customerId: id } }}
      >
        View orders <Icon name="next" size={17} />
      </Link>
      <CustomerAccess key={person.status} id={id} status={person.status} />
    </article>
  );
}

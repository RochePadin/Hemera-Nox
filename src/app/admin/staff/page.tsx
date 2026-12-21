import { notFound } from "next/navigation";
import { pageQuery } from "@/contracts/catalog";
import { requirePage } from "@/server/auth/page";
import { listStaff } from "@/server/modules/commerce/access";
import type { ListProps } from "@/features/commerce/orders";
import { Pages, statusLabel } from "@/features/commerce/shared";
import { StaffForm } from "@/features/commerce/staff";

export const metadata = { title: "Staff" };
export default async function StaffPage({ searchParams }: ListProps) {
  const actor = await requirePage("ADMIN", "access");
  const query = await searchParams;
  if (!pageQuery.safeParse(query).success) notFound();
  const { data, meta } = await listStaff(actor, query);
  return (
    <article className="catalog">
      <h1>Staff</h1>
      <p>
        Changing access signs the administrator out on all devices. Keep at
        least one active Super Admin.
      </p>
      {data.map((person) => (
        <section key={person.id} className="admin-record">
          <h2>
            {person.name}
            {person.id === actor.id ? " (you)" : ""}
          </h2>
          <p>
            {person.profile
              ? statusLabel(person.profile) + " Admin"
              : "Unassigned"}{" "}
            · {statusLabel(person.status)} · {person.id}
          </p>
          <p className="text-sm text-silver">
            Last sign-in ·{" "}
            {person.lastLoginAt
              ? new Date(person.lastLoginAt).toLocaleString("en-PH", {
                  timeZone: "Asia/Manila",
                }) + " PHT"
              : "No recorded login"}
          </p>
          <StaffForm
            key={person.status + person.profile}
            person={person}
            self={actor.id === person.id}
          />
        </section>
      ))}
      <Pages meta={meta} />
    </article>
  );
}

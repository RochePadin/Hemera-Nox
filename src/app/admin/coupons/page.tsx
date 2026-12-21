import Link from "next/link";
import { notFound } from "next/navigation";
import { couponQuery } from "@/contracts/coupons";
import { CouponEditor } from "@/features/commerce/coupon-editor";
import type { ListProps } from "@/features/commerce/orders";
import { Pages } from "@/features/commerce/shared";
import { requirePage } from "@/server/auth/page";
import { listCoupons } from "@/server/modules/commerce/coupons";
import { couponStatus } from "@/server/modules/commerce/model";

export const metadata = { title: "Coupons" };
const manila = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

export default async function Page({ searchParams }: ListProps) {
  const actor = await requirePage("ADMIN", "coupons");
  const { page, active } = await searchParams;
  if (!couponQuery.safeParse({ page, active }).success) notFound();
  const { data, meta, now } = await listCoupons(actor, { page, active });
  return (
    <section className="catalog desk">
      <h1>Coupons</h1>
      <CouponEditor />
      <nav className="editions" aria-label="Coupon availability">
        {(
          [
            ["All", undefined],
            ["Enabled", "true"],
            ["Paused", "false"],
          ] as const
        ).map(([name, value]) => (
          <Link
            key={name}
            href={{ query: value ? { active: value } : {} }}
            aria-current={value === active ? "page" : undefined}
          >
            {name}
          </Link>
        ))}
      </nav>
      {!data.length && <p className="text-silver">No coupons here yet.</p>}
      {data.map((offer) => {
        const starts = new Date(offer.startsAt),
          ends = new Date(offer.endsAt);
        const status = couponStatus(
          { active: offer.active, startsAt: starts, endsAt: ends },
          now,
        );
        return (
          <article key={offer.id} className="entry">
            <div className="min-w-0">
              <h2>
                {offer.code}{" "}
                <span className="ml-2 text-sand">{offer.percentOff}% off</span>
              </h2>
              <p className="mt-2">
                <time dateTime={offer.startsAt}>{manila.format(starts)}</time> –{" "}
                <time dateTime={offer.endsAt}>{manila.format(ends)}</time> PHT
              </p>
            </div>
            <span className="text-sand text-sm sm:ml-auto">{status}</span>
            <CouponEditor offer={offer} />
          </article>
        );
      })}
      <Pages
        meta={meta}
        filters={typeof active === "string" ? { active } : {}}
      />
    </section>
  );
}

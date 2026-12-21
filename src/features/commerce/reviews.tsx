import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icon";
import { pageQuery } from "@/contracts/catalog";
import { reviewQuery, reviewStatuses, type Review } from "@/contracts/reviews";
import { requirePage } from "@/server/auth/page";
import { reviewHistory } from "@/server/modules/commerce/reviews";
import type { ListProps } from "./orders";
import { Moderate } from "./review-actions";
import { MediaGallery } from "./attachments";
import { Pages, statusLabel } from "./shared";

const date = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

export function Impression({ review }: { review: Review }) {
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-3 text-sand">
        <span
          role="img"
          aria-label={review.rating + " out of 5 stars"}
          className="flex gap-1"
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n} className={n <= review.rating ? "rated" : ""}>
              <Icon name="rating" size={17} />
            </span>
          ))}
        </span>
        <time dateTime={review.createdAt} className="text-sm text-silver">
          {date.format(new Date(review.createdAt))}
        </time>
      </div>
      <p className="mt-2 text-sm">
        {review.alias} · Verified purchase
        {review.sizeMl &&
          " · " + review.sizeMl + " ml · " + review.concentration}
      </p>
      {review.body && (
        <p className="mt-3 max-w-prose whitespace-pre-wrap leading-relaxed">
          {review.body}
        </p>
      )}
      {(
        [
          ["longevity", "Longevity"],
          ["projection", "Projection"],
          ["scentAccuracy", "Scent accuracy"],
        ] as const
      ).map(
        ([field, label]) =>
          review[field] && (
            <p key={field} className="mt-1 text-sm">
              {label} · {review[field]} / 5
            </p>
          ),
      )}
      <MediaGallery media={review.media} />
    </div>
  );
}

export async function Reviews({
  searchParams,
  managed = false,
}: ListProps & { managed?: boolean }) {
  const actor = await requirePage(managed ? "ADMIN" : "CUSTOMER", "moderation");
  const { page, status = "PENDING" } = await searchParams;
  const query = managed ? { page, status } : { page };
  if (!(managed ? reviewQuery : pageQuery).safeParse(query).success) notFound();
  const { data, meta, names } = await reviewHistory(actor, query, managed);
  return (
    <section className="catalog">
      {!managed && (
        <Link className="return-link" href="/account">
          <Icon name="back" size={18} />
          My account
        </Link>
      )}
      <h1>{managed ? "Reviews" : "My reviews"}</h1>
      {managed && (
        <nav className="editions" aria-label="Review status">
          {reviewStatuses.map((value) => (
            <Link
              key={value}
              href={{ query: { status: value } }}
              aria-current={status === value ? "page" : undefined}
            >
              {statusLabel(value)}
            </Link>
          ))}
        </nav>
      )}
      <p role="status" className="text-silver">
        {managed
          ? meta.total +
            " " +
            String(status).toLowerCase() +
            (meta.total === 1 ? " review" : " reviews")
          : !data.length && "Review a fragrance from a delivered order."}
      </p>
      {!managed && !data.length && (
        <Link href="/account/orders" className="return-link">
          Order history <Icon name="next" size={17} />
        </Link>
      )}
      <div className="mt-5">
        {data.map((review) => (
          <article className="entry" key={review.id}>
            <div className="min-w-0">
              <h2>{names.get(review.fragranceId)}</h2>
              <Impression review={review} />
            </div>
            {managed ? (
              <Moderate
                key={review.status}
                id={review.id}
                status={review.status}
              />
            ) : (
              <span className="text-sand">{statusLabel(review.status)}</span>
            )}
          </article>
        ))}
      </div>
      <Pages
        meta={meta}
        filters={managed && typeof status === "string" ? { status } : {}}
      />
    </section>
  );
}

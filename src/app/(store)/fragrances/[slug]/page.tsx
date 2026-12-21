import Link from "next/link";
import { Icon } from "@/components/icon";
import { headers } from "next/headers";
import { currentActor } from "@/server/auth";
import { isSaved } from "@/server/modules/commerce/shopping";
import { Buy } from "@/features/commerce/cart";
import { notFound } from "next/navigation";
import { pesos, stages } from "@/contracts/catalog";
import { publicReviewQuery } from "@/contracts/reviews";
import { Flacon } from "@/features/catalog/flacon";
import { CompareButton } from "@/features/catalog/compare-button";
import { ProductView } from "@/features/catalog/product-view";
import { readFragrance } from "@/server/modules/catalog/service";
import { selectVariant } from "@/catalog/variants";
import { reviewAccess } from "@/server/modules/commerce/reviews";
import { recordOr404 } from "@/features/commerce/orders";
import { Pages } from "@/features/commerce/shared";
import { Helpful, ReviewForm } from "@/features/commerce/review-actions";
import { Impression } from "@/features/commerce/reviews";

const suggestions = {
  similar: ["star", "Similar scent"],
  hemera: ["sun", "For daylight"],
  nox: ["moon", "For evening"],
} as const;

export default async function Fragrance({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const { sku, page, sort } = await searchParams;
  const filters = publicReviewQuery.safeParse({ page, sort });
  if (!filters.success) notFound();
  const { item, recommendations, reviews } = await recordOr404(
    readFragrance(slug, { page, sort, pageSize: "5" }),
  );
  const actor = await currentActor(await headers());
  const customer =
    actor?.role === "CUSTOMER" && actor.status === "ACTIVE" ? actor : null;
  const saved = customer ? await isSaved(customer, item.id) : undefined;
  const access = customer
    ? await reviewAccess(
        customer,
        item.id,
        reviews.data.map((r) => r.id),
      )
    : null;
  const selection = selectVariant(item.variants, sku);
  if (!selection) notFound();
  const { variants, selected } = selection;
  const reviewSku = selected?.sku ?? (typeof sku === "string" ? sku : "");
  const returnTo = "/fragrances/" + item.slug + "?sku=" + (selected?.sku ?? "");
  return (
    <article className="catalog fragrance">
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/fragrances"
          className="inline-flex min-h-11 items-center gap-3 text-sm text-sand"
        >
          <Icon name="back" size={18} />
          All fragrances
        </Link>
        {selected && <CompareButton item={item} sku={selected.sku} />}
      </div>
      <div className="product">
        {selected ? (
          <ProductView
            name={item.name}
            maker={item.brand.name}
            finish={item.imageKey}
            size={selected.sizeMl}
          />
        ) : (
          <div className="product-image">
            <Flacon item={item} />
          </div>
        )}
        <div>
          <h1>{item.name}</h1>
          {item.averageRating !== null && (
            <a
              href="#reviews"
              className="inline-flex items-center gap-2 pb-2 text-sm text-sand"
            >
              <Icon name="rating" size={17} />
              {item.averageRating.toFixed(1)} · {item.ratingCount}{" "}
              {item.ratingCount === 1 ? "review" : "reviews"}
            </a>
          )}
          <p className="byline">
            <Link href={"/brands/" + item.brand.slug}>{item.brand.name}</Link>
            <span>
              {item.family.toLowerCase()} · {item.intensity.toLowerCase()}
            </span>
          </p>
          <p className="lead">{item.story}</p>
          <div
            className="actions sizes"
            role="group"
            aria-label="Size and concentration"
          >
            {variants.map((v) => (
              <Link
                key={v.id}
                href={"?sku=" + v.sku}
                scroll={false}
                aria-current={selected?.id === v.id ? "true" : undefined}
              >
                {v.sizeMl} ml · {v.concentration}
                {!v.available && " · Sold out"}
              </Link>
            ))}
          </div>
          <section className="selection" aria-live="polite" aria-atomic="true">
            {selected ? (
              <>
                <h2>{pesos(selected.unitPrice)}</h2>
                <p>
                  {selected.available ? "In stock" : "Sold out"}
                  <small>{selected.sku}</small>
                </p>
              </>
            ) : (
              <p>
                The linked bottle is unavailable. Choose a size to see its price
                and availability.
              </p>
            )}
          </section>
          {actor?.role !== "ADMIN" && (
            <Buy
              name={item.name}
              key={selected?.id}
              variant={selected}
              fragranceId={item.id}
              returnTo={returnTo}
              saved={saved}
            />
          )}
          <dl className="notes">
            {stages.map((key) => (
              <div key={key}>
                <dt>{key} notes</dt>
                <dd>{item.notes[key].map((n) => n.name).join(", ")}</dd>
              </div>
            ))}
            <div>
              <dt>Accords</dt>
              <dd>{item.accords.map((a) => a.name).join(", ")}</dd>
            </div>
          </dl>
          {item.collections.length > 0 && (
            <div className="editions">
              {item.collections.map((c) => (
                <Link key={c.id} href={"/collections/" + c.slug}>
                  {c.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
      {recommendations.length > 0 && (
        <section
          className="recommendations"
          aria-labelledby="recommendations-title"
        >
          <h2 id="recommendations-title">You may also like</h2>
          <div>
            {recommendations.map(({ fragrance, variant, kind, reason }) => {
              const [icon, label] = suggestions[kind];
              return (
                <Link
                  key={fragrance.id}
                  href={"/fragrances/" + fragrance.slug + "?sku=" + variant.sku}
                  prefetch={false}
                  className="group grid grid-cols-[min(30%,9rem)_1fr] items-center gap-4 text-sm"
                >
                  <Flacon item={fragrance} loading="lazy" />
                  <div>
                    <p className="flex items-center gap-2 text-sand">
                      <Icon name={icon} size={16} /> {label}
                    </p>
                    <h3 className="mt-1 font-display text-2xl font-semibold leading-tight group-hover:text-sand">
                      {fragrance.name}
                    </h3>
                    <p className="maker">{fragrance.brand.name}</p>
                    <p className="mt-2 text-silver first-letter:uppercase">
                      {reason}
                    </p>
                    <p>
                      {variant.sizeMl} ml · {variant.concentration} ·{" "}
                      {pesos(variant.unitPrice)}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
      <section
        className="review-section"
        id="reviews"
        aria-labelledby="reviews-title"
      >
        <div>
          <h2 id="reviews-title">Customer reviews</h2>
          <p className="text-silver">
            {item.ratingCount ? "Verified purchases" : "No reviews yet."}
          </p>
          {!!item.ratingCount && (
            <ol
              aria-label="Star distribution"
              className="my-4 grid max-w-sm gap-1 text-sm"
            >
              {[5, 4, 3, 2, 1].map((stars) => (
                <li className="flex items-center gap-3" key={stars}>
                  <span className="w-12">
                    {stars} {stars === 1 ? "star" : "stars"}
                  </span>
                  <meter
                    aria-label={stars + " stars"}
                    className="grow"
                    min={0}
                    max={item.ratingCount}
                    value={item.distribution[stars - 1]}
                  />
                  {item.distribution[stars - 1]}
                </li>
              ))}
            </ol>
          )}
          {access?.sizes.length ? (
            <ReviewForm slug={slug} sizes={access.sizes} />
          ) : access?.prior ? (
            <div className="mt-4">
              <p role="status">
                {access.prior.status === "PENDING"
                  ? "Your review is pending approval."
                  : access.prior.status === "APPROVED"
                    ? "Your review is published."
                    : "Your review was rejected."}
              </p>
              <Link className="return-link" href="/account/reviews">
                My reviews <Icon name="next" size={16} />
              </Link>
            </div>
          ) : (
            actor?.role !== "ADMIN" && (
              <p className="mt-3 text-sm text-sand">
                {!actor && (
                  <Link
                    className="underline"
                    href={{
                      pathname: "/sign-in",
                      query: { next: returnTo },
                    }}
                  >
                    Sign in
                  </Link>
                )}
                {!actor
                  ? " to review after delivery."
                  : "You can review this fragrance after delivery."}
              </p>
            )
          )}
        </div>
        <div>
          {!!item.ratingCount && (
            <nav aria-label="Sort reviews" className="editions">
              {Object.entries({
                newest: "Newest",
                highest: "Highest",
                lowest: "Lowest",
                helpful: "Most helpful",
              }).map(([value, label]) => (
                <Link
                  key={value}
                  href={{
                    query: { sku: reviewSku, sort: value },
                    hash: "reviews",
                  }}
                  aria-current={
                    filters.data.sort === value ? "page" : undefined
                  }
                >
                  {label}
                </Link>
              ))}
            </nav>
          )}
          {reviews.data.map((review) => (
            <article key={review.id} className="entry">
              <Impression review={review} />
              {access && access.prior?.id !== review.id ? (
                <Helpful
                  key={String(access.voted.has(review.id))}
                  id={review.id}
                  voted={access.voted.has(review.id)}
                  count={review.helpfulCount}
                />
              ) : (
                <small>Helpful · {review.helpfulCount}</small>
              )}
            </article>
          ))}
          <Pages
            meta={reviews.meta}
            filters={{
              sort: filters.data.sort,
              sku: reviewSku,
            }}
            hash="reviews"
          />
        </div>
      </section>
    </article>
  );
}

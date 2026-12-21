import Link from "next/link";
import { pageQuery } from "@/contracts/catalog";
import { ProductCard } from "@/features/catalog/product-card";
import { SaveButton } from "@/features/commerce/cart";
import { Pages } from "@/features/commerce/shared";
import { requirePage } from "@/server/auth/page";
import { wishlist } from "@/server/modules/commerce/shopping";

export const metadata = { title: "Wishlist" };
export default async function Wishlist({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const actor = await requirePage("CUSTOMER");
  const query = await searchParams;
  const { data, meta } = await wishlist(
    actor,
    pageQuery.safeParse(query).success ? query : {},
  );
  return (
    <article className="catalog">
      <h1>Your wishlist</h1>
      {!data.length && (
        <p className="lead">
          No saved fragrances to show here.{" "}
          <Link className="underline" href="/fragrances">
            Visit the shop
          </Link>
        </p>
      )}
      <div className="shelf mt-8">
        {data.map((item) => (
          <div className="saved-item" key={item.id}>
            <ProductCard item={item} />
            <SaveButton id={item.id} saved />
          </div>
        ))}
      </div>
      <Pages meta={meta} />
    </article>
  );
}

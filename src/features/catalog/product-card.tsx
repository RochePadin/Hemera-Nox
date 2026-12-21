import Link from "next/link";
import { pesos, type Card, type PublicVariant } from "@/contracts/catalog";
import { Flacon } from "./flacon";

export function ProductCard({
  item,
  variant,
}: {
  item: Card;
  variant?: PublicVariant;
}) {
  return (
    <Link
      href={"/fragrances/" + item.slug + (variant ? "?sku=" + variant.sku : "")}
    >
      <Flacon item={item} />
      {!item.available && <span className="sold">Sold out</span>}
      <h2>{item.name}</h2>
      <p className="maker">{item.brand.name}</p>
      <p className="price">
        From {pesos(item.fromPrice)}
        {variant && variant.unitPrice > item.fromPrice && (
          <>
            {" · Sold out"}
            <span className="block">
              In stock · {variant.sizeMl} ml · {pesos(variant.unitPrice)}
            </span>
          </>
        )}
      </p>
    </Link>
  );
}

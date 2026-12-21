import { headers } from "next/headers";
import { currentActor } from "@/server/auth";
import { comparisonCatalog } from "@/server/modules/commerce/shopping";
import { Comparison } from "@/features/catalog/comparison";

export const metadata = { title: "Compare fragrances" };

export default async function ComparePage() {
  const actor = await currentActor(await headers());
  return (
    <article className="catalog comparison">
      <Comparison
        catalog={await comparisonCatalog(actor)}
        shop={actor?.role !== "ADMIN"}
      />
    </article>
  );
}

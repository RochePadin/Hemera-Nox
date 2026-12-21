import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { currentActor } from "@/server/auth";
import { CartContents } from "@/features/commerce/cart";

export const metadata = { title: "Cart" };
export default async function CartPage({
  searchParams,
}: {
  searchParams: Promise<{ merge?: string; reduced?: string }>;
}) {
  const actor = await currentActor(await headers());
  if (actor?.role === "ADMIN") redirect("/admin");
  const params = await searchParams;
  return (
    <article className="catalog">
      <h1>Shopping cart</h1>
      <CartContents
        customer={actor?.status === "ACTIVE"}
        retry={params.merge === "retry"}
        reduced={params.reduced === "1"}
      />
    </article>
  );
}

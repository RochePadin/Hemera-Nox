import { requirePage } from "@/server/auth/page";
import { CheckoutForm } from "@/features/commerce/checkout";

export const metadata = { title: "Checkout" };
export default async function Checkout() {
  const actor = await requirePage("CUSTOMER");
  return (
    <article className="catalog">
      <h1>Checkout</h1>
      <CheckoutForm customerId={actor.id} />
    </article>
  );
}

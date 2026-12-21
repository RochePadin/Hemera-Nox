import { Settings } from "@/features/auth/forms";
import { Icon } from "@/components/icon";
import Link from "next/link";
import { requirePage } from "@/server/auth/page";

export const metadata = { title: "My account" };

export default async function Account() {
  const actor = await requirePage("CUSTOMER");
  return (
    <section className="profile max-w-md">
      <h1 className="compact">Your profile</h1>
      <p className="mt-4 wrap-anywhere">{actor.email}</p>
      <div className="editions account-shortcuts">
        <Link href="/account/orders">
          <Icon name="box" size={18} />
          Order history
        </Link>
        <Link href="/wishlist">
          <Icon name="heart" size={18} />
          Wishlist
        </Link>
        <Link href="/account/reviews">
          <Icon name="rating" size={18} />
          My reviews
        </Link>
      </div>
      <Settings name={actor.name} />
    </section>
  );
}

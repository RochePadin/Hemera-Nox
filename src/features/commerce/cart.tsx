"use client";

import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useMutation,
} from "@tanstack/react-query";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { sessionChanges } from "@/features/auth/session";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { Icon } from "@/components/icon";
import { cartEdits, cartQuery, type CartState } from "./cart-edits";
import { pesos, type PublicVariant } from "@/contracts/catalog";
import { request, message, joinCart } from "./request";

const Edits = createContext<(ReturnType<typeof cartEdits> & CartState) | null>(
  null,
);
export function useCartEdits() {
  const edits = useContext(Edits);
  if (!edits) throw new Error("Missing shopping provider");
  return edits;
}
export function Shopping({ children }: { children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  const [state, render] = useState<CartState>({ pending: [], notice: "" });
  const [edits] = useState(() => cartEdits(client, render));
  useEffect(() => {
    const refresh = () => {
      edits.discard();
      window.location.reload();
    };
    sessionChanges?.addEventListener("message", refresh);
    return () => {
      sessionChanges?.removeEventListener("message", refresh);
      edits.discard();
    };
  }, [edits]);
  return (
    <QueryClientProvider client={client}>
      <Edits value={{ ...edits, ...state }}>{children}</Edits>
    </QueryClientProvider>
  );
}
const subscribe = () => () => {};
export function useCart() {
  // The header can finish fetching before a streamed product or cart hydrates.
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const { recovery, changingOwner } = useCartEdits();
  const { data, error, refetch } = useQuery({
    ...cartQuery,
    enabled: !recovery && !changingOwner,
  });
  return {
    data: hydrated ? data : undefined,
    error: hydrated ? error : null,
    isError: hydrated && !!error,
    refetch,
  };
}
export function CartLink() {
  const { data } = useCart();
  const count = data?.lines.reduce((total, line) => total + line.quantity, 0);
  return (
    <Link
      href="/cart"
      className="icon-link bag"
      title="Cart"
      aria-label={count ? "Cart (" + count + ")" : "Cart"}
    >
      <Icon name="bag" />
      {!!count && <span>{count}</span>}
    </Link>
  );
}

export function SaveButton({ id, saved }: { id: string; saved: boolean }) {
  const router = useRouter();
  const label = saved ? "Remove from wishlist" : "Save to wishlist";
  const update = useMutation({
    mutationFn: () =>
      request("wishlist/items/" + id, z.undefined(), saved ? "DELETE" : "PUT"),
    onSuccess: () => router.refresh(),
  });
  return (
    <>
      <button
        className="icon-link save"
        data-saved={saved}
        aria-label={label}
        title={label}
        disabled={update.isPending}
        onClick={() => update.mutate()}
      >
        <Icon name="heart" />
      </button>
      {update.isError && <p role="alert">{message(update.error)}</p>}
    </>
  );
}

export function Buy({
  variant,
  name,
  fragranceId,
  returnTo,
  saved,
}: {
  variant?: PublicVariant;
  name: string;
  fragranceId: string;
  returnTo: string;
  saved?: boolean;
}) {
  const { data, isError, refetch } = useCart();
  const edit = useCartEdits();
  const position = edit.pending.findIndex((p) => p.id === variant?.id);
  const current =
    data?.lines.find((l) => l.variantId === variant?.id)?.quantity ?? 0;
  return (
    <div className="purchase">
      <div className="actions">
        {variant && (
          <button
            className="primary"
            disabled={
              !variant.available ||
              !data ||
              isError ||
              edit.changingOwner ||
              !!edit.recovery ||
              position >= 0 ||
              current >= 10
            }
            onClick={() =>
              edit.enqueue({
                id: variant.id,
                label: `${name} ${variant.sizeMl} ml · ${variant.concentration}`,
                quantity: "add",
              })
            }
          >
            <Icon name="bag" size={19} />
            <span>
              {position === 0
                ? "Saving…"
                : position > 0
                  ? "Waiting…"
                  : !variant.available
                    ? "Sold out"
                    : current >= 10
                      ? "Limit reached"
                      : "Add to cart"}
            </span>
          </button>
        )}
        {saved === undefined ? (
          <Link
            className="icon-link save"
            href={{ pathname: "/sign-in", query: { next: returnTo } }}
            title="Sign in to save"
            aria-label="Sign in to save"
          >
            <Icon name="heart" />
          </Link>
        ) : (
          <SaveButton id={fragranceId} saved={saved} />
        )}
      </div>
      {isError && !edit.recovery && (
        <button onClick={() => refetch()}>Retry loading cart</button>
      )}

      <p role="status">
        {position >= 0 && (
          <span className="mobile-cart-progress" aria-hidden="true">
            {position === 0 ? "Saving…" : "Waiting…"}
          </span>
        )}
        {current > 0 && (
          <>
            {current} in your cart ·{" "}
            <Link className="underline" href="/cart">
              View cart
            </Link>
          </>
        )}
      </p>
    </div>
  );
}

export function CartNotice() {
  const { pending, notice, recovery, refresh } = useCartEdits();
  const path = usePathname();
  if (
    !notice &&
    (!pending.length ||
      !["/cart", "/checkout", "/sign-in", "/register"].includes(path))
  )
    return null;
  return (
    <div className="paper wrap-anywhere" aria-live="polite">
      {!!pending.length && (
        <p role="status">
          Saving cart · {pending.map((p) => p.label).join(", ")}
        </p>
      )}
      {notice && <p role="alert">{notice}</p>}
      {recovery === "offline" && (
        <button className="min-h-11 underline" onClick={refresh}>
          Refresh cart
        </button>
      )}
      {recovery === "refreshing" && <p role="status">Refreshing cart…</p>}
    </div>
  );
}
export function CartContents({
  customer,
  retry,
  reduced,
}: {
  customer: boolean;
  retry: boolean;
  reduced: boolean;
}) {
  const { data, isError, refetch } = useCart();
  const edit = useCartEdits();
  const busy = !!edit.pending.length || !!edit.recovery || edit.changingOwner;
  if (retry && customer)
    return (
      <>
        <p className="lead">
          We couldn’t combine your guest cart with your account.
        </p>
        <button
          className="primary"
          disabled={busy}
          onClick={() => {
            if (edit.beginIdentityChange("merge")) void joinCart("/cart");
          }}
        >
          Retry cart merge
        </button>
      </>
    );
  if (edit.recovery) return null;
  if (isError)
    return (
      <button onClick={() => refetch()}>Cart unavailable. Try again</button>
    );
  if (!data) return <p role="status">Loading your cart…</p>;
  if (!data.lines.length && edit.pending.length) return null;
  if (!data.lines.length)
    return (
      <>
        <p className="lead flex items-center gap-3">
          <Icon name="bag" />
          Your cart is empty.
        </p>
        <Link className="primary" href="/fragrances">
          Explore fragrances
        </Link>
      </>
    );
  const ready = data.lines.every((l) => l.state === "READY");
  return (
    <>
      {reduced && (
        <p role="status">
          We combined your carts and capped matching bottles at ten per size.
          Please review the quantities.
        </p>
      )}
      <div className="ledger">
        <div>
          {data.lines.map((l) => (
            <section className="entry cart-line" key={l.variantId}>
              <div>
                <h2>{l.name}</h2>
                <small>{l.sku}</small>
                <p>
                  {l.sizeMl} ml · {l.concentration} · {pesos(l.unitPrice)} each
                </p>
                {l.state !== "READY" && (
                  <p role="alert">
                    {l.state === "UNAVAILABLE"
                      ? "Unavailable. Remove this bottle."
                      : "Too few in stock. Reduce quantity or remove."}
                  </p>
                )}
              </div>
              <div className="quantity">
                <select
                  aria-label={"Quantity for " + l.sku}
                  disabled={busy || l.state === "UNAVAILABLE"}
                  value={l.quantity}
                  onChange={(e) =>
                    edit.enqueue({
                      id: l.variantId,
                      label: l.sku,
                      quantity: Number(e.target.value),
                    })
                  }
                >
                  {Array.from({ length: 10 }, (_, i) => (
                    <option key={i + 1}>{i + 1}</option>
                  ))}
                </select>
                <button
                  className="icon-link"
                  title="Remove from cart"
                  aria-label={"Remove " + l.sku}
                  disabled={busy}
                  onClick={() =>
                    edit.enqueue({ id: l.variantId, label: l.sku, quantity: 0 })
                  }
                >
                  <Icon name="trash" size={18} />
                </button>
              </div>
              <strong>{pesos(l.quantity * l.unitPrice)}</strong>
            </section>
          ))}
          <div className="actions">
            <Link href="/fragrances">Continue shopping</Link>
            <button
              disabled={busy}
              onClick={() => edit.enqueue({ label: "Clear cart" })}
            >
              Clear cart
            </button>
          </div>
        </div>
        <aside className="paper">
          <p className="text-sand">Subtotal</p>
          <h2 aria-live="polite">{pesos(data.subtotal)}</h2>
          <p className="lead">
            ₱150 delivery within the Philippines. Stock confirmed at checkout.
          </p>
          {ready && !busy ? (
            <Link
              className="primary"
              onClick={edit.reviewed}
              href={customer ? "/checkout" : "/sign-in?next=/checkout"}
            >
              {customer ? "Checkout" : "Sign in to checkout"}
              <Icon name="next" size={18} />
            </Link>
          ) : (
            !ready && <p>Review the items flagged above.</p>
          )}
        </aside>
      </div>
    </>
  );
}

"use client";

import { Icon } from "@/components/icon";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  address,
  order,
  paymentLabels,
  quote,
  type PaymentMethod,
  type Place,
} from "@/contracts/commerce";
import { PaymentChoice } from "./payment-choice";
import { couponCode } from "@/contracts/coupons";
import { pesos } from "@/contracts/catalog";
import { customerProfile } from "@/contracts/identity";
import { useCart, useCartEdits } from "./cart";
import { request, message, StoreError } from "./request";
import { Totals } from "./shared";

const fields = [
  ["recipient", "Recipient", "name"],
  ["mobile", "Mobile number", "tel"],
  ["street", "Street and house number", "street-address"],
  ["barangay", "Barangay", "address-level3"],
  ["city", "City or municipality", "address-level2"],
  ["province", "Province or Metro Manila", "address-level1"],
  ["postalCode", "Postal code", "postal-code"],
] as const;

export function CheckoutForm({ customerId }: { customerId: string }) {
  const { pending, reviewRequired, changingOwner, recovery } = useCartEdits();
  if (pending.length || reviewRequired || changingOwner || recovery)
    return (
      <Link href="/cart" className="primary">
        Review cart
      </Link>
    );
  return <Checkout key={customerId} customerId={customerId} />;
}
function Checkout({ customerId }: { customerId: string }) {
  const { data: cart, error: cartError } = useCart();
  const client = useQueryClient();
  const [draft, setDraft] = useState("");
  const codeInput = useRef<HTMLInputElement>(null);
  const removeButton = useRef<HTMLButtonElement>(null);
  const queryKey = ["quote", customerId];
  const prices = useQuery({
    queryKey,
    queryFn: () => request("checkout/quote", quote, "POST", {}),
    staleTime: Infinity,
    gcTime: 0,
  });
  const {
    register,
    handleSubmit,
    formState: { isReady, isSubmitting, errors },
  } = useForm({
    resolver: zodResolver(address),
    defaultValues: { country: "PH" },
  });
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [simulation, setSimulation] = useState<Place["simulation"]>();
  const [pending, setPending] = useState<{ key: string; body: Place }>();
  const [error, setError] = useState("");
  const reprice = useMutation({
    mutationFn: (code: string) =>
      request(
        "checkout/quote",
        quote,
        "POST",
        code ? { couponCode: code } : {},
      ),
    onSuccess: (fresh) => {
      if (method !== "COD" && fresh.total !== prices.data?.total)
        setSimulation(undefined);
      client.setQueryData(queryKey, fresh);
      setDraft("");
      setError("");
    },
  });
  const [retryDelay, setRetryDelay] = useState(0);
  useEffect(() => {
    if (reprice.isSuccess || reprice.isError)
      (codeInput.current ?? removeButton.current)?.focus();
  }, [reprice.isSuccess, reprice.isError]);
  useEffect(() => {
    if (!retryDelay) return;
    const timer = window.setTimeout(() => {
      setRetryDelay(0);
      setError("You can now retry the same order or check order history.");
    }, retryDelay * 1000);
    return () => window.clearTimeout(timer);
  }, [retryDelay]);
  const expected = pending?.body.expected ?? prices.data;
  const historyReminder = (
    <p>
      Already submitted an order? Check your{" "}
      <Link className="underline" href="/account/orders">
        Order history
      </Link>{" "}
      first.
    </p>
  );
  if (!expected || !cart) {
    const cause = prices.error ?? cartError;
    return cause ? (
      <>
        <p role="alert">{message(cause)}</p>
        {historyReminder}
        <Link className="primary" href="/cart">
          Review cart
        </Link>
      </>
    ) : (
      <p role="status">Checking prices and availability…</p>
    );
  }
  const busy = isSubmitting || !!pending;
  const applied = expected.couponCode;
  const code = draft.trim().toUpperCase();
  const invalid = code !== "" && !couponCode.safeParse(code).success;
  const blocked = reprice.isPending || !!code;
  return (
    <form
      method="post"
      className="ledger"
      noValidate
      onSubmit={handleSubmit(async (shipping) => {
        if (
          !method ||
          !simulation ||
          blocked ||
          retryDelay ||
          isSubmitting ||
          (error && !pending)
        )
          return;
        const attempt = pending ?? {
          key: crypto.randomUUID(),
          body: {
            address: shipping,
            method,
            simulation,
            expected,
          },
        };
        setPending(attempt);
        setError("");
        try {
          if ((await request("me", customerProfile)).id !== customerId) {
            window.location.replace("/account/orders");
            return;
          }
          const receipt = await request(
            "checkout",
            order,
            "POST",
            attempt.body,
            attempt.key,
          );
          window.location.replace("/account/orders/" + receipt.id);
        } catch (reason) {
          if (reason instanceof StoreError && reason.status === 429) {
            const seconds = reason.retryAfter ?? 60;
            setRetryDelay(seconds);
            setError(
              `Wait ${seconds} second${seconds === 1 ? "" : "s"} before retrying this order.`,
            );
          } else if (
            reason instanceof StoreError &&
            (reason.status === 401 || reason.status === 403)
          ) {
            window.location.replace("/account/orders");
          } else if (reason instanceof StoreError && reason.status < 500) {
            setPending(undefined);
            setError(message(reason));
          } else
            setError(
              "We couldn't confirm the result. Retry this same order or check your order history.",
            );
        }
      })}
    >
      <div>
        <h2>Delivery address</h2>
        {!pending && historyReminder}
        <p className="lead">
          Demo only. Use fictional details for a Philippine address. No parcel
          will be sent.
        </p>
        <fieldset disabled={busy} className="address">
          <legend className="sr-only">Philippine shipping address</legend>
          {fields.map(([key, label, autoComplete]) => (
            <label key={key}>
              {label}
              <input
                {...register(key)}
                type={key === "mobile" ? "tel" : "text"}
                required
                placeholder={key === "mobile" ? "+639XXXXXXXXX" : undefined}
                autoComplete={autoComplete}
                maxLength={
                  key === "postalCode" ? 4 : key === "street" ? 180 : 100
                }
                inputMode={key === "postalCode" ? "numeric" : undefined}
                aria-invalid={!!errors[key]}
                aria-describedby={errors[key] ? key + "-error" : undefined}
              />
              {errors[key] && (
                <span role="alert" id={key + "-error"}>
                  {errors[key].message}
                </span>
              )}
            </label>
          ))}
        </fieldset>
        <PaymentChoice
          method={method}
          disabled={busy}
          onChange={(value) => {
            setMethod(value);
            setSimulation(value === "COD" ? "APPROVE" : undefined);
          }}
        />
        {method && (
          <section className="paper">
            <div aria-live="polite">
              {method !== "COD" && (
                <svg
                  className="payment-scan"
                  viewBox="0 0 80 80"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M6 25V6H25M55 6H74V25M74 55V74H55M25 74H6V55" />
                  <path d="M40 14Q42 38 66 40Q42 42 40 66Q38 42 14 40Q38 38 40 14Z" />
                  <path d="M1 40H79" />
                </svg>
              )}
              <h2>
                {method === "COD"
                  ? "Due on delivery"
                  : method === "GCASH" || method === "MAYA"
                    ? "Wallet confirmation"
                    : "QR Ph merchant payment"}
              </h2>
              <p className="mt-2 text-sand">
                Simulation only · Hemera Nox · {paymentLabels[method]} · PHP{" "}
                {pesos(expected.total)}
              </p>
            </div>
            {method === "COD" ? (
              <p>
                Place your order to confirm this amount. No money will be
                collected.
              </p>
            ) : (
              <>
                <p>
                  Choose a result for this simulated payment. No scan or
                  transfer is needed.
                </p>
                <fieldset className="simulation" disabled={busy}>
                  <legend className="sr-only">Payment result</legend>
                  {(["APPROVE", "DECLINE"] as const).map((result) => (
                    <label key={result}>
                      <input
                        type="radio"
                        name="simulation"
                        required
                        checked={simulation === result}
                        onChange={() => setSimulation(result)}
                      />
                      {result === "APPROVE" ? "Approve" : "Decline"}
                    </label>
                  ))}
                </fieldset>
                <p className="text-silver">
                  {simulation === "DECLINE"
                    ? "A failed attempt will appear in your history. Your cart is kept."
                    : "No money will be charged."}
                </p>
              </>
            )}
          </section>
        )}
      </div>
      <aside className="paper">
        <h2>Order summary</h2>
        {expected.lines.map((l) => {
          const bottle = cart.lines.find((c) => c.variantId === l.variantId);
          return (
            <div className="entry" key={l.variantId}>
              <div>
                <strong>{bottle?.name ?? "Item changed"}</strong>
                {bottle && (
                  <p>
                    {bottle.sizeMl} ml · {bottle.concentration}
                  </p>
                )}
                <p>
                  {l.quantity} × {pesos(l.unitPrice)}
                </p>
              </div>
              <span>{pesos(l.quantity * l.unitPrice)}</span>
            </div>
          );
        })}
        <fieldset disabled={busy || reprice.isPending} className="min-w-0">
          <legend className="sr-only">Coupon</legend>
          {applied ? (
            <div className="flex flex-wrap items-center gap-3 text-sm text-sand">
              <Icon name="coupon" />
              <button
                ref={removeButton}
                type="button"
                className="py-2 underline"
                onClick={() => reprice.mutate("")}
              >
                Remove coupon
              </button>
              {error && !pending && (
                <button
                  type="button"
                  className="py-2 underline"
                  onClick={() => reprice.mutate(applied)}
                >
                  Refresh quote
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-end gap-3">
              <label className="grow">
                Coupon code
                <input
                  ref={codeInput}
                  autoComplete="off"
                  maxLength={32}
                  className="uppercase"
                  value={draft}
                  aria-invalid={invalid || reprice.isError}
                  aria-describedby="coupon-feedback"
                  onChange={(e) => {
                    setDraft(e.target.value);
                    reprice.reset();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (code && !invalid) reprice.mutate(code);
                    }
                  }}
                />
              </label>
              <button
                type="button"
                className="min-h-11 text-sand underline"
                disabled={!code || invalid}
                onClick={() => reprice.mutate(code)}
              >
                Apply
              </button>
            </div>
          )}
          <div id="coupon-feedback" className="text-sm">
            {invalid || reprice.isError ? (
              <p role="alert">
                {invalid
                  ? "Use 3–32 letters or digits."
                  : message(reprice.error)}
              </p>
            ) : (
              <p
                className={
                  applied && !reprice.isPending ? "sr-only" : "mt-1 text-silver"
                }
                role="status"
              >
                {reprice.isPending
                  ? "Checking prices…"
                  : code
                    ? "Apply or clear the code to continue."
                    : applied
                      ? "Coupon applied. You save " +
                        pesos(expected.discount) +
                        "."
                      : reprice.isSuccess && "Coupon removed."}
              </p>
            )}
          </div>
        </fieldset>
        <Totals value={expected} />
        {error && !reprice.isError && <p role="alert">{error}</p>}
        {error && !pending ? (
          <a href="/checkout" className="primary">
            Review a fresh quote
          </a>
        ) : (
          <button
            disabled={
              !isReady ||
              !simulation ||
              isSubmitting ||
              retryDelay > 0 ||
              blocked
            }
            className="primary"
          >
            <Icon name="bag" size={19} />
            {isSubmitting
              ? "Confirming…"
              : pending
                ? "Retry same order"
                : "Place simulated order"}
          </button>
        )}
        <Link href={pending ? "/account/orders" : "/cart"}>
          {pending ? "Order history" : "Edit cart"}
        </Link>
      </aside>
    </form>
  );
}

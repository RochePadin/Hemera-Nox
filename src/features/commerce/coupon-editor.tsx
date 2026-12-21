"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Icon } from "@/components/icon";
import { coupon, couponInput, type Coupon } from "@/contracts/coupons";
import { request, message } from "./request";

// The demo schedules in Philippine time, independent of the operator's browser zone.
function manila(value: string) {
  return new Date(Date.parse(value) + 8 * 3600000)
    .toISOString()
    .slice(0, -1)
    .replace(/:00\.000$/, "");
}
function utc(value: string) {
  const instant = new Date(value + "+08:00");
  return Number.isFinite(instant.getTime()) ? instant.toISOString() : "";
}

export function CouponEditor({ offer }: { offer?: Coupon }) {
  const router = useRouter();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(couponInput),
  });
  function close() {
    reset();
    setOpen(false);
    trigger.current?.focus();
  }
  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-disabled={isSubmitting}
        aria-expanded={open}
        className={
          offer
            ? "inline-flex min-h-11 items-center gap-2 text-sm underline"
            : "primary"
        }
        aria-label={offer ? "Edit " + offer.code : undefined}
        onClick={() => {
          if (isSubmitting) return;
          setNotice("");
          if (open) close();
          else setOpen(true);
        }}
      >
        {offer ? (
          "Edit"
        ) : (
          <>
            <Icon name="plus" size={17} />
            New coupon
          </>
        )}
      </button>
      {notice && (
        <span className="text-sand text-sm ml-3" role="status">
          {notice}
        </span>
      )}
      {open && (
        <form
          className="paper basis-full"
          noValidate
          onSubmit={(event) =>
            handleSubmit(async (draft) => {
              try {
                if (offer) {
                  const fields = [
                    "percentOff",
                    "active",
                    "startsAt",
                    "endsAt",
                  ] as const;
                  const patch = Object.fromEntries(
                    fields
                      .filter((key) => draft[key] !== offer[key])
                      .map((key) => [key, draft[key]]),
                  );
                  if (!Object.keys(patch).length) {
                    close();
                    return;
                  }
                  await request(
                    "admin/coupons/" + offer.id,
                    coupon,
                    "PATCH",
                    patch,
                  );
                } else {
                  await request("admin/coupons", coupon, "POST", draft);
                }
                setNotice(offer ? "Saved." : "Coupon created.");
                close();
                router.refresh();
              } catch (reason) {
                setError("root", { message: message(reason) });
              }
            })(event)
          }
        >
          <fieldset
            disabled={isSubmitting}
            className="grid min-w-0 gap-4 sm:grid-cols-2 min-[1440px]:grid-cols-4 [color-scheme:dark]"
          >
            <legend className="sr-only">
              {offer ? "Edit coupon" : "New coupon"}
            </legend>
            <label>
              Coupon code
              <input
                {...register("code", {
                  setValueAs: (s: string) => s.trim().toUpperCase(),
                })}
                defaultValue={offer?.code}
                readOnly={!!offer}
                maxLength={32}
                required
                autoComplete="off"
                className="uppercase"
                aria-invalid={!!errors.code}
              />
              {errors.code && <span role="alert">{errors.code.message}</span>}
            </label>
            <label>
              Percent off
              <input
                type="number"
                min={1}
                max={100}
                required
                defaultValue={offer?.percentOff}
                {...register("percentOff", { valueAsNumber: true })}
                aria-invalid={!!errors.percentOff}
              />
              {errors.percentOff && (
                <span role="alert">Enter a whole number from 1 to 100.</span>
              )}
            </label>
            {(["startsAt", "endsAt"] as const).map((key) => (
              <label key={key}>
                {key === "startsAt" ? "Starts" : "Ends"} (Manila)
                <input
                  type="datetime-local"
                  required
                  step="any"
                  defaultValue={offer ? manila(offer[key]) : undefined}
                  {...register(key, { setValueAs: utc })}
                  aria-invalid={!!errors[key]}
                />
                {errors[key] && (
                  <span role="alert">
                    {key === "endsAt"
                      ? "Enter an end time after the start."
                      : "Enter a start time."}
                  </span>
                )}
              </label>
            ))}
          </fieldset>
          <div className="actions">
            <button className="primary" disabled={isSubmitting}>
              {isSubmitting
                ? "Saving…"
                : offer
                  ? "Save changes"
                  : "Create coupon"}
            </button>
            <button type="button" disabled={isSubmitting} onClick={close}>
              Cancel
            </button>
            <label>
              Enabled
              <input
                {...register("active")}
                type="checkbox"
                className="size-5 accent-sand"
                defaultChecked={offer?.active ?? true}
                disabled={isSubmitting}
              />
            </label>
          </div>
          {errors.root && <p role="alert">{errors.root.message}</p>}
        </form>
      )}
    </>
  );
}

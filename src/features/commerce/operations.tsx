"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  customer,
  allowed,
  managedOrder,
  type Order,
  type Customer,
  type Transition,
} from "@/contracts/commerce";
import { request, message } from "./request";

export function ChangeStatus({
  id,
  status,
  items,
  prepaid,
}: Pick<Order, "id" | "status" | "items"> & { prepaid: boolean }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const change = useMutation({
    mutationFn: (body: Transition) =>
      request(
        "admin/orders/" + id + "/transitions",
        managedOrder,
        "POST",
        body,
      ),
    onSuccess: () => router.refresh(),
  });
  const options = allowed[status];
  if (!options.length) return null;
  const disabled = change.isPending || change.isSuccess;
  return (
    <section>
      <h2>Fulfillment</h2>
      {options.includes("RETURNED") ? (
        <form
          method="post"
          onSubmit={(event) => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            change.mutate({
              expectedStatus: status,
              status: "RETURNED",
              reason: String(values.get("reason")),
              inspections: items.map((item) => {
                const resellable = Number(values.get(item.id));
                return {
                  orderItemId: item.id,
                  resellable,
                  damaged: item.quantity - resellable,
                };
              }),
            });
          }}
        >
          <h3>Warehouse inspection</h3>
          <p>
            Count the bottles fit for resale. All others will be recorded as
            damaged.{" "}
            {prepaid && "Confirming will refund the full simulated payment."}
          </p>
          {items.map((item) => (
            <label key={item.id}>
              Resellable bottles · {item.fragranceName} · {item.sizeMl} ml{" "}
              {item.concentration} · {item.quantity} received
              <input
                name={item.id}
                type="number"
                required
                min={0}
                max={item.quantity}
              />
            </label>
          ))}
          <label>
            Inspection notes
            <input name="reason" required maxLength={500} />
          </label>
          <button className="primary" disabled={disabled}>
            Confirm warehouse receipt
          </button>
        </form>
      ) : confirm ? (
        <form
          method="post"
          onSubmit={(event) => {
            event.preventDefault();
            change.mutate({
              expectedStatus: status,
              status: status === "SHIPPED" ? "DELIVERY_FAILED" : "CANCELLED",
              reason: String(new FormData(event.currentTarget).get("reason")),
            });
          }}
        >
          <p>
            {status === "SHIPPED"
              ? "Stock will remain unchanged until warehouse inspection."
              : "All bottles will be restored to stock."}{" "}
            {!prepaid && "The unpaid balance will be voided."}
          </p>
          <label>
            {status === "SHIPPED" ? "Failure reason" : "Cancellation reason"}
            <input name="reason" required maxLength={500} />
          </label>
          <div className="actions">
            <button className="primary" disabled={disabled}>
              {status === "SHIPPED"
                ? "Confirm failed delivery"
                : prepaid
                  ? "Confirm refund"
                  : "Confirm cancellation"}
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => setConfirm(false)}
            >
              Keep order
            </button>
          </div>
        </form>
      ) : (
        <div className="actions">
          {options.includes("PROCESSING") && (
            <button
              className="primary"
              disabled={disabled}
              onClick={() =>
                change.mutate({ expectedStatus: status, status: "PROCESSING" })
              }
            >
              Start processing
            </button>
          )}
          {options.includes("SHIPPED") && (
            <form
              method="post"
              onSubmit={(e) => {
                e.preventDefault();
                const trackingRef = String(
                  new FormData(e.currentTarget).get("tracking"),
                );
                change.mutate({
                  expectedStatus: status,
                  status: "SHIPPED",
                  trackingRef,
                });
              }}
            >
              <label>
                Tracking reference
                <input
                  name="tracking"
                  required
                  pattern="[A-Za-z0-9\-]+"
                  maxLength={64}
                  title="Letters, digits and hyphens"
                />
              </label>
              <button className="primary" disabled={disabled}>
                Mark shipped
              </button>
            </form>
          )}
          {options.includes("DELIVERED") && (
            <button
              className="primary"
              disabled={disabled}
              onClick={() =>
                change.mutate({ expectedStatus: status, status: "DELIVERED" })
              }
            >
              {prepaid ? "Mark delivered" : "Mark delivered and collect cash"}
            </button>
          )}
          {options.includes("DELIVERY_FAILED") && (
            <button disabled={disabled} onClick={() => setConfirm(true)}>
              Record failed delivery
            </button>
          )}
          {options.includes("CANCELLED") && (
            <button disabled={disabled} onClick={() => setConfirm(true)}>
              {prepaid ? "Cancel and refund" : "Cancel order"}
            </button>
          )}
        </div>
      )}
      {change.error && (
        <p role="alert">
          {message(change.error)}{" "}
          <button onClick={() => router.refresh()}>Refresh order</button>
        </p>
      )}
    </section>
  );
}

export function CustomerAccess({
  id,
  status,
}: Pick<Customer, "id" | "status">) {
  const router = useRouter();
  const suspend = status === "ACTIVE";
  const [reason, setReason] = useState("");
  const change = useMutation({
    mutationFn: () =>
      request("admin/customers/" + encodeURIComponent(id), customer, "PATCH", {
        status: suspend ? "SUSPENDED" : "ACTIVE",
        reason: suspend ? reason : undefined,
      }),
    onSuccess: () => router.refresh(),
  });
  return (
    <div className="actions">
      {suspend && (
        <label>
          Suspension reason
          <input
            required
            maxLength={240}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
      )}
      <button
        disabled={
          change.isPending || change.isSuccess || (suspend && !reason.trim())
        }
        onClick={() => {
          if (
            !suspend ||
            window.confirm(
              "Suspend this customer and sign out all their sessions?",
            )
          )
            change.mutate();
        }}
      >
        {suspend ? "Suspend customer" : "Reactivate customer"}
      </button>
      {change.error && <p role="alert">{message(change.error)}</p>}
    </div>
  );
}

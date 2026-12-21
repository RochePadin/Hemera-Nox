"use client";
import { useState, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { returnView, type ReturnView } from "@/contracts/returns";
import type { AdminProfile } from "@/contracts/access";
import { request, message, StoreError } from "./request";
import { Attachments } from "./attachments";
import { statusLabel } from "./shared";

type Line = { label: string; variantId: string; quantity: number };
function Confirm({
  path,
  children,
  button,
  build,
  busy = false,
  create = false,
}: {
  path: string;
  children: ReactNode;
  button: string;
  build: (form: FormData) => unknown;
  busy?: boolean;
  create?: boolean;
}) {
  const router = useRouter();
  const error = useRef<HTMLParagraphElement>(null);
  const [draft, setDraft] = useState<{ body: unknown; key?: string }>();
  const send = useMutation({
    mutationFn: (attempt: NonNullable<typeof draft>) =>
      request(path, returnView, "POST", attempt.body, attempt.key),
    onSuccess: () => router.refresh(),
    onError: (e) => {
      if (e instanceof StoreError && e.status < 500 && e.status !== 429) {
        setDraft(undefined);
        if (e.status === 409) router.refresh();
      }
      requestAnimationFrame(() => error.current?.focus());
    },
  });
  return (
    <form
      method="post"
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (draft) {
          send.mutate(draft);
          return;
        }
        const data = new FormData(e.currentTarget);
        const body = build(data);
        send.reset();
        setDraft({ body, key: create ? crypto.randomUUID() : undefined });
      }}
    >
      <fieldset disabled={!!draft} className="grid gap-3">
        {children}
      </fieldset>
      {draft && !send.isSuccess && (
        <p role="status">
          {send.isError
            ? "Result unconfirmed. Retry or refresh the receipt."
            : "Confirm this action before continuing."}
        </p>
      )}
      {send.error && (
        <p role="alert" ref={error} tabIndex={-1}>
          {message(send.error)}
        </p>
      )}
      <div className="actions">
        <button
          className="primary"
          disabled={busy || send.isPending || send.isSuccess}
        >
          {send.isSuccess
            ? "Saved"
            : send.isPending
              ? "Saving…"
              : draft
                ? send.isError
                  ? "Retry"
                  : "Confirm " + button.toLowerCase()
                : button}
        </button>
        {draft && send.isIdle && (
          <button type="button" onClick={() => setDraft(undefined)}>
            Go back
          </button>
        )}
      </div>
    </form>
  );
}
export function OpenReturn({ id, items }: { id: string; items: Line[] }) {
  const [mediaIds, setMediaIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(false);
  return (
    <details>
      <summary className="cursor-pointer underline">Request a return</summary>
      <Confirm
        create
        path={"orders/" + id + "/returns"}
        button="Submit request"
        busy={busy || !selected}
        build={(data) => ({
          lines: items
            .map((i) => ({
              variantId: i.variantId,
              quantity: Number(data.get(i.variantId)),
            }))
            .filter((i) => i.quantity),
          reason: data.get("reason"),
          explanation: data.get("explanation"),
          mediaIds,
        })}
      >
        <div
          className="grid gap-2"
          onChange={(e) => {
            if (e.target instanceof HTMLInputElement && e.target.form) {
              const form = new FormData(e.target.form);
              setSelected(items.some((i) => Number(form.get(i.variantId)) > 0));
            }
          }}
        >
          {items.map((i) => (
            <label key={i.variantId}>
              {i.label} · up to {i.quantity}
              <input
                type="number"
                required
                name={i.variantId}
                min={0}
                max={i.quantity}
                defaultValue={0}
              />
            </label>
          ))}
        </div>
        <label>
          Return reason
          <input required name="reason" maxLength={240} />
        </label>
        <label>
          What happened?
          <textarea required name="explanation" maxLength={2000} />
        </label>
        <Attachments purpose="RETURN" onBusy={setBusy} onChange={setMediaIds} />
      </Confirm>
    </details>
  );
}
export function Actions({
  item: c,
  profile,
  items,
}: {
  item: ReturnView;
  profile: AdminProfile | null;
  items: Line[];
}) {
  const options: string[] = [];
  if (!profile) {
    if (c.status === "APPROVED") options.push("SHIP");
    if (c.canAppeal) options.push("APPEAL");
  } else {
    if (c.status === "SUBMITTED" && profile === "OPERATIONS")
      options.push("APPROVE", "REJECT");
    if (c.status === "SHIPPED") options.push("RECEIVE");
    if (c.status === "RECEIVED") options.push("INSPECT");
    if (c.canResolve) options.push("UPHOLD", "OVERTURN");
    if (c.lines.some((l) => l.authorized)) options.push("REFUND");
  }
  return (
    <>
      {options.map((action) => (
        <Confirm
          key={action}
          button={action === "SHIP" ? "Record shipment" : statusLabel(action)}
          path={(profile ? "admin" : "me") + "/returns/" + c.id + "/actions"}
          build={(data) => ({
            action,
            expectedRevision: c.revision,
            ...(data.get("reason") ? { reason: data.get("reason") } : {}),
            ...(action === "SHIP"
              ? { trackingRef: data.get("trackingRef") }
              : {}),
            ...(action === "INSPECT"
              ? {
                  lines: c.lines.map(({ variantId }) => ({
                    variantId,
                    resellable: Number(data.get(variantId + "resellable")),
                    damaged: Number(data.get(variantId + "damaged")),
                    missing: Number(data.get(variantId + "missing")),
                  })),
                }
              : {}),
          })}
        >
          {action === "SHIP" && (
            <label>
              Simulated tracking reference
              <input
                name="trackingRef"
                required
                pattern="[a-zA-Z0-9\-]{1,64}"
                maxLength={64}
              />
            </label>
          )}
          {action === "INSPECT" && (
            <>
              <p>
                Operations must record any missing units and explain the
                difference.
              </p>
              {c.lines.map((l) => (
                <fieldset key={l.variantId}>
                  <legend>
                    {items.find((i) => i.variantId === l.variantId)?.label} ×{" "}
                    {l.quantity}
                  </legend>
                  {["resellable", "damaged", "missing"].map((field) => (
                    <label key={field}>
                      {statusLabel(field.toUpperCase())}
                      <input
                        required
                        type="number"
                        min={0}
                        max={
                          field === "missing" && profile !== "OPERATIONS"
                            ? 0
                            : l.quantity
                        }
                        name={l.variantId + field}
                        defaultValue={0}
                      />
                    </label>
                  ))}
                </fieldset>
              ))}
            </>
          )}
          {[
            "APPEAL",
            "REJECT",
            "UPHOLD",
            "OVERTURN",
            "REFUND",
            "INSPECT",
          ].includes(action) && (
            <label>
              {statusLabel(action)} reason
              {action === "INSPECT" && " (required for missing units)"}
              <input
                name="reason"
                required={action !== "INSPECT"}
                maxLength={240}
              />
            </label>
          )}
        </Confirm>
      ))}
    </>
  );
}

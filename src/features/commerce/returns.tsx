import type { Order } from "@/contracts/commerce";
import { pesos } from "@/contracts/catalog";
import type { Actor } from "@/server/auth/policy";
import { returnHistory } from "@/server/modules/commerce/returns";
import { windowMs } from "@/server/modules/commerce/refund-math";
import { OpenReturn, Actions } from "./return-actions";
import { MediaGallery } from "./attachments";
import { statusLabel } from "./shared";

const date = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});
export async function ReturnPanel({
  actor,
  order,
}: {
  actor: Actor;
  order: Order;
}) {
  const { cases, now } = await returnHistory(
    actor,
    order.id,
    actor.role === "ADMIN",
  );
  const delivery = order.events.find((e) => e.status === "DELIVERED");
  if (!delivery) return null;
  const deadline = new Date(Date.parse(delivery.createdAt) + windowMs);
  const items = order.items.map((i) => ({
    variantId: i.variantId,
    label: i.fragranceName + " · " + i.sizeMl + " ml",
    quantity:
      i.quantity -
      cases.reduce(
        (n, c) =>
          n + (c.lines.find((l) => l.variantId === i.variantId)?.quantity ?? 0),
        0,
      ),
  }));
  const available = items.filter((i) => i.quantity > 0);
  return (
    <section className="return-panel mt-10 grid gap-6">
      <h2>Returns &amp; refunds</h2>
      {actor.role === "CUSTOMER" && available.length > 0 && (
        <>
          <p>
            Request a return before {date.format(deadline)} PHT. Delivery is
            refunded with the final bottle.
          </p>
          {deadline > now ? (
            <OpenReturn key={cases.length} id={order.id} items={available} />
          ) : (
            <p>New requests are closed.</p>
          )}
        </>
      )}
      {!cases.length && actor.role === "ADMIN" && <p>No returns requested.</p>}
      {cases.map((c) => (
        <section key={c.id} className="paper grid gap-4">
          <h3>
            Return {c.id.slice(0, 8).toUpperCase()} · {statusLabel(c.status)}
          </h3>
          <p>
            {c.reason} · {c.explanation}
          </p>
          <MediaGallery media={c.media} />
          {c.lines.map((l) => (
            <p key={l.variantId}>
              {items.find((i) => i.variantId === l.variantId)?.label} ×{" "}
              {l.quantity}
              {l.resellable + l.damaged + l.missing > 0 && (
                <>
                  <br />
                  {l.resellable} for resale · {l.damaged} damaged · {l.missing}{" "}
                  missing
                </>
              )}
              <br />
              {l.authorized} awaiting settlement · {l.credited} settled
            </p>
          ))}
          <ol className="history">
            {c.events.map((e, i) => (
              <li key={i}>
                {statusLabel(e.action)} {e.reason && "· " + e.reason}{" "}
                {e.trackingRef && "· " + e.trackingRef}
                {e.amount !== null &&
                  " · " + pesos(e.amount) + " for " + e.quantity + " unit(s)"}
                <small>{date.format(new Date(e.createdAt))} PHT</small>
              </li>
            ))}
          </ol>
          {c.appealBy && (
            <p>
              {c.canAppeal ? "Appeal before" : "Appeal window closed"}{" "}
              {date.format(new Date(c.appealBy))} PHT
            </p>
          )}
          {c.status === "APPEALED" && !c.canResolve && (
            <p>Awaiting an independent Super Admin decision.</p>
          )}
          <Actions
            key={c.revision}
            item={c}
            profile={actor.adminProfile}
            items={items}
          />
        </section>
      ))}
    </section>
  );
}

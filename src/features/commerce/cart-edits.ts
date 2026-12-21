import type { QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { cart, type Cart } from "@/contracts/commerce";
import { request, StoreError } from "./request";

export const cartQuery = {
  queryKey: ["cart"],
  queryFn: () => request("cart", cart),
};

type Edit =
  | {
      id: string;
      label: string;
      quantity: "add" | number;
    }
  | { label: string; id?: never; quantity?: never };

export type CartState = {
  pending: readonly Edit[];
  notice: string;
  reviewRequired?: boolean;
  changingOwner?: boolean;
  recovery?: "refreshing" | "offline" | "waiting";
};

export function cartEdits(
  client: QueryClient,
  render: (state: CartState) => void,
) {
  let pending: Edit[] = [];
  let notice = "";
  let recovery: CartState["recovery"];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  let reviewRequired = false;
  let changingOwner = false;
  const update = () =>
    render({ pending, notice, recovery, reviewRequired, changingOwner });
  function stop(keepCurrent = false) {
    const skipped = pending.slice(1).map((p) => p.label);
    if (skipped.length) notice += " " + skipped.join(", ") + " not sent.";
    pending = keepCurrent ? pending.slice(0, 1) : [];
  }

  function delay(error: unknown, retry: boolean) {
    if (!(error instanceof StoreError) || error.status !== 429) return false;
    const seconds = error.retryAfter ?? 60;
    recovery = "waiting";
    const savedNotice = notice;
    notice +=
      " Wait " +
      seconds +
      (seconds === 1 ? " second" : " seconds") +
      " before retrying.";
    timer = setTimeout(() => {
      notice = savedNotice;
      recovery = "offline";
      if (retry) void refresh();
      else update();
    }, seconds * 1000);
    update();
    return true;
  }

  async function refresh() {
    if (recovery === "waiting" || recovery === "refreshing") return;
    const owner = generation;
    recovery = "refreshing";
    update();
    await client.cancelQueries({ queryKey: cartQuery.queryKey });
    if (owner !== generation) return;
    try {
      await client.fetchQuery({ ...cartQuery, networkMode: "always" });
      if (owner !== generation) return;
      recovery = undefined;
    } catch (error) {
      if (owner !== generation) return;
      stop();
      if (delay(error, false)) return;
      recovery = "offline";
    }
    update();
  }

  async function write(edit: Edit): Promise<Cart> {
    if (!edit.id) {
      await request("cart", z.undefined(), "DELETE");
      return { lines: [], subtotal: 0 };
    }
    const current = client.getQueryData<Cart>(cartQuery.queryKey);
    const count =
      current?.lines.find((line) => line.variantId === edit.id)?.quantity ?? 0;
    if (current && edit.quantity === "add" && count >= 10) {
      reviewRequired = true;
      notice += " " + edit.label + " has reached the limit of 10.";
      return current;
    }
    const quantity = edit.quantity === "add" ? count + 1 : edit.quantity;
    return request(
      "cart/items/" + edit.id,
      cart,
      quantity ? "PUT" : "DELETE",
      quantity ? { quantity } : undefined,
    );
  }

  async function save() {
    const owner = generation;
    while (pending.length) {
      const edit = pending[0];
      try {
        const data = await write(edit);
        if (owner !== generation) return;
        await client.cancelQueries({ queryKey: cartQuery.queryKey });
        if (owner !== generation) return;
        client.setQueryData(cartQuery.queryKey, data);
      } catch (error) {
        if (owner !== generation) return;
        reviewRequired = true;
        const stock =
          error instanceof StoreError &&
          (error.detail?.code === "OUT_OF_STOCK" ||
            error.detail?.code === "ITEM_UNAVAILABLE");
        notice +=
          " " +
          edit.label +
          " · " +
          (error instanceof StoreError && error.status < 500
            ? error.message
            : "Save unconfirmed. Review your cart.");
        if (!stock) stop();
        if (delay(error, true)) return;
        await refresh();
        if (owner !== generation || !pending.length) return;
      }
      pending = pending.slice(1);
      update();
    }
  }

  return {
    refresh,
    beginIdentityChange(action: "sign-in" | "sign-out" | "merge") {
      if (changingOwner || (pending.length && action !== "sign-out"))
        return false;
      changingOwner = true;
      if (action === "sign-out" && pending.length > 1) {
        stop(true);
        reviewRequired = true;
      }
      update();
      return true;
    },
    identityUnchanged() {
      changingOwner = false;
      update();
    },
    reviewed() {
      if (!pending.length && !recovery) {
        notice = "";
        reviewRequired = false;
        update();
      }
    },
    enqueue(edit: Edit) {
      if (recovery || changingOwner) return;
      if (
        pending.length &&
        (edit.quantity !== "add" || pending.some((p) => p.id === edit.id))
      )
        return;
      if (!pending.length) notice = "";
      pending = [...pending, edit];
      update();
      if (pending.length === 1) void save();
    },
    discard() {
      generation++;
      void client.cancelQueries({ queryKey: cartQuery.queryKey });
      clearTimeout(timer);
      recovery = undefined;
      changingOwner = false;
      reviewRequired = false;
      pending = [];
      notice = "";
      update();
    },
  };
}

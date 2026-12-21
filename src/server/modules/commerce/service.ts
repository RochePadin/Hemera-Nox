import { changeStaff, listStaff } from "./access";
import { activity, exportActivity } from "./activity";
import { readReturns, submitReturn, actOnReturn } from "./returns";
import { setHelpful } from "./reviews";
import type { Actor } from "../../auth/policy";
import { catalogRequest } from "../catalog/service";
import {
  cartRequest,
  mergeCart,
  quoteCart,
  wishlist,
  saveFragrance,
} from "./shopping";
import { readOrder, listOrders, placeOrder, transitionOrder } from "./orders";
import {
  customers,
  getCustomer,
  setCustomerStatus,
  dashboard,
  salesReport,
} from "./admin";
import { cartInput, customerPatch } from "../../../contracts/commerce";
import { moderateReview, reviewHistory, submitReview } from "./reviews";
import { listCoupons, saveCoupon } from "./coupons";

type Result = {
  data: unknown;
  meta?: unknown;
  issued?: string;
  created?: boolean;
};
export async function storeRequest(
  actor: Actor | null,
  method: string,
  path: string[],
  query: Record<string, string>,
  body: unknown,
  token?: string,
  key?: string,
): Promise<Result> {
  const managed = path[0] === "admin";
  const [resource, identifier, child] = managed ? path.slice(1) : path;
  if (
    !managed &&
    resource === "fragrances" &&
    child === "reviews" &&
    method === "POST"
  )
    return { data: await submitReview(actor, identifier, body) };
  if (resource === "me" && identifier === "reviews" && path[3] === "helpful")
    return {
      data: { helpfulCount: await setHelpful(actor, child, method === "PUT") },
    };
  if (resource === "returns" || (resource === "me" && identifier === "returns"))
    return {
      data: await actOnReturn(actor, managed ? identifier : child, body),
    };
  switch (resource) {
    case "staff":
      return identifier
        ? { data: await changeStaff(actor, identifier, body) }
        : listStaff(actor, query);
    case "activity":
      return identifier
        ? { data: await exportActivity(actor, query) }
        : activity(actor, query);
    case "coupons":
      if (method === "GET") return listCoupons(actor, query);
      return { data: await saveCoupon(actor, body, identifier) };
    case "me":
      return reviewHistory(actor, query);
    case "reviews":
      if (identifier)
        return { data: await moderateReview(actor, identifier, body) };
      return reviewHistory(actor, query, true);
    case "cart":
      if (identifier === "merge")
        return { data: await mergeCart(actor, token) };
      return cartRequest(
        actor,
        token,
        method,
        child,
        method === "PUT" ? cartInput.parse(body).quantity : undefined,
      );
    case "wishlist":
      if (!child) return wishlist(actor, query);
      await saveFragrance(actor, child, method === "PUT");
      return { data: null };
    case "checkout": {
      if (identifier === "quote") return { data: await quoteCart(actor, body) };
      if (!key) throw new Error("Missing validated checkout key");
      const result = await placeOrder(actor, key, body);
      return { data: result.order, created: result.created };
    }
    case "orders":
      if (child === "returns") {
        if (method === "GET")
          return { data: await readReturns(actor, identifier, managed) };
        if (!key) throw Error("Return key required");
        return submitReturn(actor, identifier, key, body);
      }
      if (!identifier) return listOrders(actor, query, managed);
      if (child === "transitions")
        return { data: await transitionOrder(actor, identifier, body) };
      return { data: await readOrder(actor, identifier, managed) };
    case "dashboard":
      return { data: await dashboard(actor) };
    case "analytics":
      return { data: await salesReport(actor, query) };
    case "customers":
      if (!identifier) return customers(actor, query);
      return {
        data:
          method === "PATCH"
            ? await setCustomerStatus(
                actor,
                identifier,
                customerPatch.parse(body),
              )
            : await getCustomer(actor, identifier),
      };
    default:
      return catalogRequest(actor, method, path, query, body);
  }
}

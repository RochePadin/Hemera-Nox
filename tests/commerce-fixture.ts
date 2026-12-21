import { deepStrictEqual } from "node:assert";
import { rm } from "node:fs/promises";
import { and, eq, gte, inArray, lt } from "drizzle-orm";
import type { Place } from "../src/contracts/commerce";
import type { Actor } from "../src/server/auth/policy";
import { db, pool } from "../src/server/db";
import * as t from "../src/server/db/schema";
import { editCatalog } from "../src/server/modules/catalog/repository";
import { saveProduct } from "../src/server/modules/catalog/writes";
import { hash } from "../src/server/modules/commerce/model";
import { adjust } from "../src/server/modules/catalog/inventory";
import {
  cartRequest,
  quoteCart,
} from "../src/server/modules/commerce/shopping";
import {
  placeOrder,
  transitionOrder,
} from "../src/server/modules/commerce/orders";

export async function verifyCommerceDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  deepStrictEqual(
    [url.hostname, url.port, url.pathname],
    ["127.0.0.1", "55432", "/hemera_nox_test"],
  );
  const { rows } = await pool.query(
    "select current_database() as db, inet_server_port() as port",
  );
  deepStrictEqual(rows[0], { db: "hemera_nox_test", port: 55432 });
}

export const address: Place["address"] = {
  recipient: "Test",
  street: "Fictional 1",
  barangay: "Sample",
  province: "Metro Manila",
  city: "Manila",
  postalCode: "0123",
  mobile: "+639000000000",
  country: "PH",
};

function fragrance() {
  const brandId = crypto.randomUUID(),
    fragranceId = crypto.randomUUID(),
    collectionId: string = crypto.randomUUID(),
    accordId = crypto.randomUUID(),
    variantId = crypto.randomUUID(),
    secondVariantId = crypto.randomUUID();
  const notes = ["Pear", "Jasmine", "Cedar"].map((name) => ({
    id: crypto.randomUUID(),
    name: name + " " + fragranceId.slice(0, 8),
  }));
  return {
    brandId,
    fragranceId,
    collectionId,
    accordId,
    variantId,
    secondVariantId,
    notes,
  };
}

export async function commerceFixture() {
  await verifyCommerceDatabase();
  const primary = fragrance();
  const products: ReturnType<typeof fragrance>[] = [];
  const code =
    "DAWN" + primary.brandId.replaceAll("-", "").slice(0, 24).toUpperCase();
  const guests = new Set<string>();
  function trackGuest(token?: string) {
    if (token) guests.add(hash(token));
  }
  const emails: string[] = [];
  function email() {
    const value = crypto.randomUUID() + "@example.test";
    emails.push(value);
    return value;
  }
  async function user(role: Actor["role"] = "CUSTOMER") {
    const [actor] = await db
      .insert(t.user)
      .values({
        id: crypto.randomUUID(),
        name: role === "ADMIN" ? "Operator" : "Buyer",
        email: email(),
        role,
        adminProfile: role === "ADMIN" ? "SUPER" : null,
      })
      .returning();
    return actor;
  }
  async function catalog(
    admin: Actor,
    {
      name = "Pearl Evening",
      imageKey = "rose",
      stock = 4,
      secondStock = 0,
      price = 300000,
      collectionSlug,
    }: {
      name?: string;
      imageKey?: import("../src/contracts/catalog").Product["imageKey"];
      stock?: number;
      secondStock?: number;
      price?: number;
      collectionSlug?: string;
    } = {},
  ) {
    const record = products.length ? fragrance() : primary;
    products.push(record);
    const {
      brandId,
      fragranceId,
      collectionId,
      accordId,
      variantId,
      secondVariantId,
      notes,
    } = record;
    const slug = collectionSlug ?? collectionId;
    const pyramid = {
      top: [notes[0].id],
      heart: [notes[1].id],
      base: [notes[2].id],
    };
    return editCatalog(async (tx) => {
      await tx
        .insert(t.brands)
        .values({ id: brandId, slug: brandId, name: "Moon", story: "Fixture" });
      const [collection] = await tx
        .select({ id: t.collections.id })
        .from(t.collections)
        .where(eq(t.collections.slug, slug));
      if (!collection)
        await tx.insert(t.collections).values({
          id: collectionId,
          slug,
          name: slug === collectionId ? "Dusk" : slug.toUpperCase(),
          story: "Fixture",
        });
      await tx
        .insert(t.accords)
        .values({ id: accordId, name: "Floral " + fragranceId.slice(0, 8) });
      await tx.insert(t.notes).values(notes);
      await saveProduct(tx, {
        id: fragranceId,
        brandId,
        slug: fragranceId,
        name,
        story: "Fixture",
        family: "FLORAL",
        intensity: "LIGHT",
        imageKey,
        moods: ["CALM"],
        occasions: ["EVENING"],
        collectionIds: [collection?.id ?? collectionId],
        accordIds: [accordId],
        notes: pyramid,
        status: "PUBLISHED",
      });
      for (const [id, sizeMl, unitPrice, delta] of [
        [variantId, 50, price, stock],
        [secondVariantId, 30, 190000, secondStock],
      ] as const) {
        await tx.insert(t.variants).values({
          id,
          sku: id.toUpperCase(),
          fragranceId,
          concentration: "EDP",
          sizeMl,
          unitPrice,
        });
        await tx.insert(t.inventory).values({ variantId: id });
        if (delta > 0)
          await adjust(tx, id, admin.id, {
            delta,
            expectedOnHand: 0,
            reason: "Opening stock",
          });
      }
      return {
        ...record,
        collectionId: collection?.id ?? collectionId,
        notes: pyramid,
      };
    });
  }
  async function purchase(
    buyer: Actor,
    {
      id = primary.variantId,
      simulation = "APPROVE",
      createdAt,
    }: {
      id?: string;
      simulation?: Place["simulation"];
      createdAt?: Date;
    } = {},
  ) {
    await cartRequest(buyer, undefined, "PUT", id, 1);
    const { order } = await placeOrder(buyer, crypto.randomUUID(), {
      address,
      expected: await quoteCart(buyer),
      simulation,
    });
    if (createdAt) {
      await db
        .update(t.orders)
        .set({ createdAt })
        .where(eq(t.orders.id, order.id));
    }
    return order.id;
  }
  async function cleanup() {
    await editCatalog(async (tx) => {
      const ids = products.flatMap((p) => [p.variantId, p.secondVariantId]);
      const fragrances = products.map((p) => p.fragranceId);
      const users = tx
        .select({ id: t.user.id })
        .from(t.user)
        .where(inArray(t.user.email, emails));
      const owned = tx
        .select({ id: t.orders.id })
        .from(t.orders)
        .where(inArray(t.orders.customerId, users));
      await tx.delete(t.movements).where(inArray(t.movements.variantId, ids));
      await tx
        .delete(t.helpfulVotes)
        .where(inArray(t.helpfulVotes.customerId, users));
      const uploads = await tx
        .delete(t.media)
        .where(inArray(t.media.ownerId, users))
        .returning({ id: t.media.id });
      for (const { id } of uploads)
        await rm(".local/tmp/media-test/" + id, { force: true });
      await tx
        .delete(t.reviews)
        .where(inArray(t.reviews.fragranceId, fragrances));
      const cases = tx
        .select({ id: t.returnCases.id })
        .from(t.returnCases)
        .where(inArray(t.returnCases.orderId, owned));
      await tx
        .delete(t.returnUnits)
        .where(inArray(t.returnUnits.caseId, cases));
      await tx
        .delete(t.returnEvents)
        .where(inArray(t.returnEvents.caseId, cases));
      await tx
        .delete(t.returnCases)
        .where(inArray(t.returnCases.orderId, owned));
      await tx
        .delete(t.inspectionLines)
        .where(
          inArray(
            t.inspectionLines.orderItemId,
            tx
              .select({ id: t.orderItems.id })
              .from(t.orderItems)
              .where(inArray(t.orderItems.orderId, owned)),
          ),
        );
      await tx
        .delete(t.refunds)
        .where(
          inArray(
            t.refunds.paymentId,
            tx
              .select({ id: t.payments.id })
              .from(t.payments)
              .where(inArray(t.payments.orderId, owned)),
          ),
        );
      await tx
        .delete(t.orderEvents)
        .where(inArray(t.orderEvents.orderId, owned));
      await tx.delete(t.payments).where(inArray(t.payments.orderId, owned));
      await tx.delete(t.orderItems).where(inArray(t.orderItems.orderId, owned));
      await tx.delete(t.orders).where(inArray(t.orders.customerId, users));
      await tx.delete(t.coupons).where(eq(t.coupons.code, code));
      await tx.delete(t.wishlist).where(inArray(t.wishlist.userId, users));
      await tx.delete(t.carts).where(inArray(t.carts.userId, users));
      await tx.delete(t.carts).where(inArray(t.carts.guestDigest, [...guests]));
      await tx.delete(t.inventory).where(inArray(t.inventory.variantId, ids));
      await tx.delete(t.variants).where(inArray(t.variants.id, ids));
      await tx
        .delete(t.membership)
        .where(inArray(t.membership.fragranceId, fragrances));
      await tx.delete(t.blend).where(inArray(t.blend.fragranceId, fragrances));
      await tx
        .delete(t.pyramid)
        .where(inArray(t.pyramid.fragranceId, fragrances));
      await tx.delete(t.notes).where(
        inArray(
          t.notes.id,
          products.flatMap((p) => p.notes.map((n) => n.id)),
        ),
      );
      await tx.delete(t.accords).where(
        inArray(
          t.accords.id,
          products.map((p) => p.accordId),
        ),
      );
      await tx.delete(t.collections).where(
        inArray(
          t.collections.id,
          products.map((p) => p.collectionId),
        ),
      );
      await tx.delete(t.fragrances).where(inArray(t.fragrances.id, fragrances));
      await tx.delete(t.brands).where(
        inArray(
          t.brands.id,
          products.map((p) => p.brandId),
        ),
      );
      await tx
        .delete(t.adminActivity)
        .where(inArray(t.adminActivity.actorId, users));
      await tx.delete(t.user).where(inArray(t.user.email, emails));
    });
  }
  return {
    fragranceId: primary.fragranceId,
    variantId: primary.variantId,
    secondVariantId: primary.secondVariantId,
    code,
    email,
    user,
    catalog,
    purchase,
    trackGuest,
    cleanup,
  };
}

export async function ship(admin: Actor, id: string) {
  await transitionOrder(admin, id, {
    expectedStatus: "PAID",
    status: "PROCESSING",
  });
  await transitionOrder(admin, id, {
    expectedStatus: "PROCESSING",
    status: "SHIPPED",
    trackingRef: "HN-0123",
  });
}

export async function deliver(admin: Actor, id: string) {
  await ship(admin, id);
  return transitionOrder(admin, id, {
    expectedStatus: "SHIPPED",
    status: "DELIVERED",
  });
}

export async function emptySalesPeriod() {
  const day = 86_400_000;
  const date = (time: number) => new Date(time).toISOString().slice(0, 10);
  const midnight = (time: number) => new Date(date(time) + "T00:00:00+08:00");
  // Check both report days and the day on either side for existing orders.
  let start = Date.now() - 4 * day;
  while (
    await db.$count(
      t.orders,
      and(
        gte(t.orders.createdAt, midnight(start - day)),
        lt(t.orders.createdAt, midnight(start + 3 * day)),
      ),
    )
  )
    start -= 4 * day;
  return {
    previous: date(start - day),
    selected: date(start),
    next: date(start + day),
    from: midnight(start),
    to: midnight(start + day),
  };
}

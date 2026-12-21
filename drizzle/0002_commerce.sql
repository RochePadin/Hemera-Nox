CREATE TYPE "public"."order_status" AS ENUM('PAYMENT_FAILED', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('PAID', 'FAILED', 'REFUNDED');--> statement-breakpoint
CREATE TABLE "cart_items" (
	"cart_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	CONSTRAINT "cart_items_cart_id_variant_id_pk" PRIMARY KEY("cart_id","variant_id"),
	CONSTRAINT "cart_quantity" CHECK ("cart_items"."quantity" BETWEEN 1 AND 10)
);
--> statement-breakpoint
CREATE TABLE "carts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text,
	"guest_digest" text,
	"expires_at" timestamp with time zone,
	CONSTRAINT "carts_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "carts_guest_digest_unique" UNIQUE("guest_digest"),
	CONSTRAINT "one_cart_owner" CHECK (("carts"."user_id" IS NOT NULL AND "carts"."guest_digest" IS NULL AND "carts"."expires_at" IS NULL) OR ("carts"."user_id" IS NULL AND "carts"."guest_digest" IS NOT NULL AND "carts"."expires_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "order_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"sequence" integer NOT NULL,
	"status" "order_status" NOT NULL,
	"tracking_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_position" UNIQUE("order_id","sequence"),
	CONSTRAINT "positive_sequence" CHECK ("order_events"."sequence">0)
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"sku" text NOT NULL,
	"brand_name" text NOT NULL,
	"fragrance_name" text NOT NULL,
	"concentration" "concentration" NOT NULL,
	"size_ml" integer NOT NULL,
	"unit_price" integer NOT NULL,
	"quantity" integer NOT NULL,
	"line_total" bigint NOT NULL,
	CONSTRAINT "purchased_variant" UNIQUE("order_id","variant_id"),
	CONSTRAINT "snapshot_total" CHECK ("order_items"."quantity" BETWEEN 1 AND 10 AND "order_items"."unit_price">0 AND "order_items"."line_total"="order_items"."quantity" * "order_items"."unit_price")
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" text NOT NULL,
	"attempt_key" uuid NOT NULL,
	"request_hash" text NOT NULL,
	"status" "order_status" NOT NULL,
	"currency" text DEFAULT 'PHP' NOT NULL,
	"subtotal" bigint NOT NULL,
	"discount" bigint NOT NULL,
	"shipping" bigint NOT NULL,
	"total" bigint NOT NULL,
	"shipping_address" jsonb NOT NULL,
	"tracking_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_attempt" UNIQUE("customer_id","attempt_key"),
	CONSTRAINT "order_totals" CHECK ("orders"."currency"='PHP' AND "orders"."subtotal" >= "orders"."discount" AND "orders"."discount" >= 0 AND "orders"."shipping" >= 0 AND "orders"."total" = "orders"."subtotal" - "orders"."discount" + "orders"."shipping"),
	CONSTRAINT "order_tracking" CHECK (("orders"."status" IN ('SHIPPED','DELIVERED')) = ("orders"."tracking_ref" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"status" "payment_status" NOT NULL,
	"provider" text DEFAULT 'SIMULATED' NOT NULL,
	"amount" bigint NOT NULL,
	"refunded_at" timestamp with time zone,
	CONSTRAINT "payments_order_id_unique" UNIQUE("order_id"),
	CONSTRAINT "simulated_payment" CHECK ("payments"."provider"='SIMULATED' AND "payments"."amount">=0 AND ("payments"."status"='REFUNDED')=("payments"."refunded_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "wishlist_items" (
	"user_id" text NOT NULL,
	"fragrance_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wishlist_items_user_id_fragrance_id_pk" PRIMARY KEY("user_id","fragrance_id")
);
--> statement-breakpoint
ALTER TABLE "stock_movements" DROP CONSTRAINT "adjustment_only";--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "order_item_id" uuid;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_cart_id_carts_id_fk" FOREIGN KEY ("cart_id") REFERENCES "public"."carts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_variant_id_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."variants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "carts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_variant_id_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."variants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_user_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wishlist_items" ADD CONSTRAINT "wishlist_items_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wishlist_items" ADD CONSTRAINT "wishlist_items_fragrance_id_fragrances_id_fk" FOREIGN KEY ("fragrance_id") REFERENCES "public"."fragrances"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cart_variant" ON "cart_items" USING btree ("variant_id");--> statement-breakpoint
CREATE INDEX "cart_expiry" ON "carts" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "event_actor" ON "order_events" USING btree ("actor_id");--> statement-breakpoint
CREATE INDEX "variant_sales" ON "order_items" USING btree ("variant_id");--> statement-breakpoint
CREATE INDEX "customer_orders" ON "orders" USING btree ("customer_id","created_at","id");--> statement-breakpoint
CREATE INDEX "fulfillment_queue" ON "orders" USING btree ("status","created_at","id");--> statement-breakpoint
CREATE INDEX "saved_order" ON "wishlist_items" USING btree ("user_id","created_at","fragrance_id");--> statement-breakpoint
CREATE INDEX "saved_fragrance" ON "wishlist_items" USING btree ("fragrance_id");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "one_movement_per_cause" UNIQUE("order_item_id","cause");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "movement_cause" CHECK (("stock_movements"."cause"='ADJUSTMENT' AND "stock_movements"."order_item_id" IS NULL) OR ("stock_movements"."order_item_id" IS NOT NULL AND (("stock_movements"."cause"='SALE' AND "stock_movements"."delta"<0) OR ("stock_movements"."cause"='REVERSAL' AND "stock_movements"."delta">0))));
CREATE TABLE "coupons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"percent_off" integer NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"active" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coupons_code_unique" UNIQUE("code"),
	CONSTRAINT "coupon_code_format" CHECK ("coupons"."code" ~ '^[A-Z0-9]{3,32}$'),
	CONSTRAINT "coupon_percentage" CHECK ("coupons"."percent_off" BETWEEN 1 AND 100),
	CONSTRAINT "coupon_window" CHECK ("coupons"."starts_at" < "coupons"."ends_at")
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "coupon_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "coupon_code" text;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_coupon_id_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."coupons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_coupon" ON "orders" USING btree ("coupon_id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_coupon_snapshot" CHECK (("orders"."coupon_id" IS NULL AND "orders"."coupon_code" IS NULL AND "orders"."discount"=0) OR ("orders"."coupon_id" IS NOT NULL AND "orders"."coupon_code" IS NOT NULL));
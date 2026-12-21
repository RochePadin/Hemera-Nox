CREATE TYPE "public"."admin_profile" AS ENUM('SUPER', 'OPERATIONS', 'CATALOG');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('COD', 'GCASH', 'MAYA', 'MARIBANK', 'UNIONBANK', 'BDO', 'BPI');--> statement-breakpoint
ALTER TYPE "public"."order_status" ADD VALUE 'CONFIRMED';--> statement-breakpoint
ALTER TYPE "public"."order_status" ADD VALUE 'DELIVERY_FAILED';--> statement-breakpoint
ALTER TYPE "public"."order_status" ADD VALUE 'RETURNED';--> statement-breakpoint
ALTER TYPE "public"."payment_status" ADD VALUE 'UNPAID';--> statement-breakpoint
ALTER TYPE "public"."payment_status" ADD VALUE 'VOIDED';--> statement-breakpoint
ALTER TYPE "public"."payment_status" ADD VALUE 'PARTIALLY_REFUNDED';--> statement-breakpoint
CREATE TABLE "helpful_votes" (
	"customer_id" text NOT NULL,
	"review_id" uuid NOT NULL,
	CONSTRAINT "helpful_votes_review_id_customer_id_pk" PRIMARY KEY("review_id","customer_id")
);
--> statement-breakpoint
CREATE TABLE "inspection_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_item_id" uuid NOT NULL,
	"resellable" integer NOT NULL,
	"damaged" integer NOT NULL,
	CONSTRAINT "inspection_counts" CHECK ("inspection_lines"."resellable" >= 0 AND "inspection_lines"."damaged" >= 0 AND "inspection_lines"."resellable" + "inspection_lines"."damaged" <= 10)
);
--> statement-breakpoint
CREATE TABLE "refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid NOT NULL,
	"source_id" text NOT NULL,
	"actor_id" text,
	"reason" text NOT NULL,
	"amount" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refunds_source_id_unique" UNIQUE("source_id"),
	CONSTRAINT "refund_valid" CHECK ("refunds"."amount">0 AND length(btrim("refunds"."reason")) BETWEEN 1 AND 500 AND ("refunds"."actor_id" IS NOT NULL OR "refunds"."source_id"='legacy:' || "refunds"."payment_id"))
);
--> statement-breakpoint
CREATE TABLE "return_case" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"customer_id" text NOT NULL,
	"attempt_key" uuid NOT NULL,
	"request_hash" text NOT NULL,
	"status" text DEFAULT 'SUBMITTED' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"reason" text NOT NULL,
	"explanation" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "buyer_return_key" UNIQUE("customer_id","attempt_key"),
	CONSTRAINT "return_progress" CHECK ("return_case"."revision">0 AND "return_case"."status" IN ('SUBMITTED','APPROVED','REJECTED','APPEALED','SHIPPED','RECEIVED','INSPECTED','CLOSED'))
);
--> statement-breakpoint
CREATE TABLE "return_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"revision" integer NOT NULL,
	"action" text NOT NULL,
	"reason" text,
	"tracking_ref" text,
	"amount" bigint,
	"quantity" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "case_revision" UNIQUE("case_id","revision"),
	CONSTRAINT "nonnegative_credit" CHECK ("return_events"."amount">=0)
);
--> statement-breakpoint
CREATE TABLE "return_units" (
	"case_id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"ordinal" integer NOT NULL,
	"condition" text,
	"authorization" uuid,
	"settlement" uuid,
	CONSTRAINT "return_units_order_item_id_ordinal_pk" PRIMARY KEY("order_item_id","ordinal"),
	CONSTRAINT "unit_bounds" CHECK ("return_units"."ordinal" BETWEEN 1 AND 10 AND ("return_units"."settlement" IS NULL OR "return_units"."authorization" IS NOT NULL) AND "return_units"."condition" IN ('RESALE','DAMAGED','MISSING'))
);
--> statement-breakpoint
CREATE TABLE "media" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"purpose" text NOT NULL,
	"mime" text NOT NULL,
	"bytes" integer NOT NULL,
	"duration_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"review_id" uuid,
	"case_id" uuid,
	"position" integer,
	CONSTRAINT "review_attachment" UNIQUE("review_id","position"),
	CONSTRAINT "return_attachment" UNIQUE("case_id","position"),
	CONSTRAINT "media_type" CHECK (("media"."mime"='image/jpeg' AND "media"."duration_ms" IS NULL AND "media"."bytes" BETWEEN 1 AND 5242880) OR ("media"."mime"='video/webm' AND "media"."purpose"='REVIEW' AND "media"."duration_ms" IS NOT NULL AND "media"."duration_ms" BETWEEN 1 AND 15000 AND "media"."bytes" BETWEEN 1 AND 26214400)),
	CONSTRAINT "media_target" CHECK ((("media"."purpose"='REVIEW' AND "media"."case_id" IS NULL) OR ("media"."purpose"='RETURN' AND "media"."review_id" IS NULL)) AND ("media"."position" IS NULL)=("media"."case_id" IS NULL AND "media"."review_id" IS NULL) AND "media"."position" BETWEEN 0 AND 5)
);
--> statement-breakpoint
CREATE TABLE "activity_reason" (
	"event_id" uuid PRIMARY KEY NOT NULL,
	"reason" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admin_activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" text NOT NULL,
	"profile" "admin_profile" NOT NULL,
	"category" text NOT NULL,
	"action" text NOT NULL,
	"target_id" text NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"source" text DEFAULT 'OPERATOR' NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"reason_category" text
);
--> statement-breakpoint
CREATE TABLE "logout_intent" (
	"session_id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "demo_manifest" (
	"namespace" text PRIMARY KEY NOT NULL,
	"anchor" timestamp with time zone NOT NULL,
	"records" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stock_movements" DROP CONSTRAINT "one_movement_per_cause";--> statement-breakpoint
ALTER TABLE "stock_movements" DROP CONSTRAINT "movement_cause";--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT "order_tracking";--> statement-breakpoint
ALTER TABLE "reviews" ALTER COLUMN "body" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "admin_profile" "admin_profile";--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "inspection_line_id" uuid;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "method" "payment_method";--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "collected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "longevity" integer;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "projection" integer;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "scent_accuracy" integer;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "order_item_id" uuid;--> statement-breakpoint
ALTER TABLE "helpful_votes" ADD CONSTRAINT "helpful_votes_customer_id_user_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "helpful_votes" ADD CONSTRAINT "helpful_votes_review_id_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."reviews"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspection_lines" ADD CONSTRAINT "inspection_lines_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_case" ADD CONSTRAINT "return_case_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_case" ADD CONSTRAINT "return_case_customer_id_user_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_events" ADD CONSTRAINT "return_events_case_id_return_case_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."return_case"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_events" ADD CONSTRAINT "return_events_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_units" ADD CONSTRAINT "return_units_case_id_return_case_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."return_case"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_units" ADD CONSTRAINT "return_units_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_units" ADD CONSTRAINT "return_units_authorization_return_events_id_fk" FOREIGN KEY ("authorization") REFERENCES "public"."return_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_units" ADD CONSTRAINT "return_units_settlement_return_events_id_fk" FOREIGN KEY ("settlement") REFERENCES "public"."return_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_review_id_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."reviews"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_case_id_return_case_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."return_case"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_reason" ADD CONSTRAINT "activity_reason_event_id_admin_activity_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."admin_activity"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_activity" ADD CONSTRAINT "admin_activity_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "logout_intent" ADD CONSTRAINT "logout_intent_session_id_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customer_votes" ON "helpful_votes" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "inspection_item" ON "inspection_lines" USING btree ("order_item_id");--> statement-breakpoint
CREATE INDEX "refund_payment" ON "refunds" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "refund_actor" ON "refunds" USING btree ("actor_id");--> statement-breakpoint
CREATE INDEX "cases_by_order" ON "return_case" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "return_queue" ON "return_case" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "units_by_case" ON "return_units" USING btree ("case_id");--> statement-breakpoint
CREATE INDEX "owner_uploads" ON "media" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE INDEX "media_expiry" ON "media" USING btree ("created_at") WHERE "media"."position" IS NULL;--> statement-breakpoint
CREATE INDEX "activity_actor_time" ON "admin_activity" USING btree ("actor_id","occurred_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "activity_category_time" ON "admin_activity" USING btree ("category","occurred_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_inspection_line_id_inspection_lines_id_fk" FOREIGN KEY ("inspection_line_id") REFERENCES "public"."inspection_lines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "one_movement_per_cause" ON "stock_movements" USING btree ("order_item_id","cause") WHERE "stock_movements"."cause" IN ('SALE','REVERSAL');--> statement-breakpoint
CREATE INDEX "review_receipt" ON "reviews" USING btree ("order_item_id");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_inspection_line_id_unique" UNIQUE("inspection_line_id");--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "admin_profile_only" CHECK ("user"."role" = 'ADMIN' OR "user"."admin_profile" IS NULL);--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "movement_cause" CHECK (("stock_movements"."cause"='RETURN')=("stock_movements"."inspection_line_id" IS NOT NULL) AND (("stock_movements"."cause"='ADJUSTMENT' AND "stock_movements"."order_item_id" IS NULL) OR ("stock_movements"."order_item_id" IS NOT NULL AND (("stock_movements"."cause"='SALE' AND "stock_movements"."delta"<0) OR ("stock_movements"."cause" IN ('REVERSAL','RETURN') AND "stock_movements"."delta">0)))));--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_tracking" CHECK (("orders"."status"::text IN ('SHIPPED','DELIVERED','DELIVERY_FAILED','RETURNED')) = ("orders"."tracking_ref" IS NOT NULL));--> statement-breakpoint
UPDATE payments p SET created_at=o.created_at,collected_at=CASE WHEN p.status::text IN ('PAID','REFUNDED') THEN o.created_at END FROM orders o WHERE p.order_id=o.id;
--> statement-breakpoint
INSERT INTO refunds(payment_id,source_id,amount,reason,created_at) SELECT id,'legacy:'||id,amount,'Legacy cancellation',refunded_at FROM payments WHERE status='REFUNDED';
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payment_collection" CHECK (("payments"."status"::text IN ('PAID','PARTIALLY_REFUNDED','REFUNDED')) = ("payments"."collected_at" IS NOT NULL) AND ("payments"."status"::text NOT IN ('UNPAID','VOIDED') OR "payments"."method" IS NOT DISTINCT FROM 'COD') AND ("payments"."method" IS DISTINCT FROM 'COD' OR "payments"."status"::text <> 'FAILED'));--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "review_feedback" CHECK ("reviews"."longevity" BETWEEN 1 AND 5 AND "reviews"."projection" BETWEEN 1 AND 5 AND "reviews"."scent_accuracy" BETWEEN 1 AND 5);
--> statement-breakpoint
WITH eligible AS (
  SELECT r.id, i.id AS item_id, i.variant_id,
         row_number() OVER (PARTITION BY r.id ORDER BY e.created_at DESC, i.id DESC) AS priority
  FROM reviews r
  JOIN orders o ON o.customer_id = r.customer_id
  JOIN order_events e ON e.order_id = o.id AND e.status = 'DELIVERED' AND e.created_at <= r.created_at
  JOIN order_items i ON i.order_id = o.id
  JOIN variants v ON v.id = i.variant_id AND v.fragrance_id = r.fragrance_id
  WHERE r.order_item_id IS NULL
)
UPDATE reviews r SET order_item_id = e.item_id
FROM eligible e
WHERE e.id = r.id AND e.priority = 1
AND e.id IN (SELECT id FROM eligible GROUP BY id HAVING count(DISTINCT variant_id) = 1);

--> statement-breakpoint
CREATE FUNCTION record_admin_session() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  assigned admin_profile;
  current_status user_status;
  account_role user_role;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT role, status, admin_profile INTO account_role, current_status, assigned
      FROM "user" WHERE id = NEW.user_id FOR SHARE;
    IF current_status IS DISTINCT FROM 'ACTIVE' OR (account_role = 'ADMIN' AND assigned IS NULL) THEN
      RAISE EXCEPTION 'Inactive account';
    END IF;
    IF account_role = 'ADMIN' THEN
      INSERT INTO admin_activity(actor_id,profile,category,action,target_id)
        VALUES(NEW.user_id,assigned,'AUTH','LOGIN',NEW.user_id);
    END IF;
    RETURN NEW;
  END IF;

  DELETE FROM logout_intent WHERE session_id = OLD.id AND created_at > clock_timestamp() - interval '1 minute';
  IF FOUND THEN
    INSERT INTO admin_activity(actor_id,profile,category,action,target_id)
      SELECT id,admin_profile,'AUTH','LOGOUT',id FROM "user"
      WHERE id = OLD.user_id AND role = 'ADMIN' AND admin_profile IS NOT NULL;
  END IF;
  RETURN OLD;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER admin_session_created AFTER INSERT ON "session"
  FOR EACH ROW EXECUTE FUNCTION record_admin_session();
--> statement-breakpoint
CREATE TRIGGER admin_session_removed BEFORE DELETE ON "session"
  FOR EACH ROW EXECUTE FUNCTION record_admin_session();


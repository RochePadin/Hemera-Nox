CREATE TYPE "public"."review_status" AS ENUM('PENDING', 'APPROVED', 'REJECTED');--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" text NOT NULL,
	"fragrance_id" uuid NOT NULL,
	"rating" integer NOT NULL,
	"body" text NOT NULL,
	"status" "review_status" DEFAULT 'PENDING' NOT NULL,
	"moderated_by" text,
	"moderated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "one_fragrance_review" UNIQUE("customer_id","fragrance_id"),
	CONSTRAINT "review_rating" CHECK ("reviews"."rating" BETWEEN 1 AND 5),
	CONSTRAINT "review_body" CHECK (length(btrim("reviews"."body")) BETWEEN 1 AND 2000),
	CONSTRAINT "review_moderation" CHECK (("reviews"."status" = 'PENDING') = ("reviews"."moderated_by" IS NULL) AND ("reviews"."moderated_by" IS NULL) = ("reviews"."moderated_at" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_customer_id_user_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_fragrance_id_fragrances_id_fk" FOREIGN KEY ("fragrance_id") REFERENCES "public"."fragrances"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_moderated_by_user_id_fk" FOREIGN KEY ("moderated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fragrance_reviews" ON "reviews" USING btree ("fragrance_id","status","created_at","id");--> statement-breakpoint
CREATE INDEX "review_queue" ON "reviews" USING btree ("status","created_at","id");
CREATE TYPE "public"."brand_kind" AS ENUM('HOUSE', 'PARTNER');--> statement-breakpoint
CREATE TYPE "public"."concentration" AS ENUM('EDC', 'EDT', 'EDP', 'PARFUM');--> statement-breakpoint
CREATE TYPE "public"."fragrance_family" AS ENUM('FRESH', 'FLORAL', 'WOODY', 'AMBER', 'GOURMAND');--> statement-breakpoint
CREATE TYPE "public"."bottle_image" AS ENUM('citrus', 'rose', 'amber', 'violet', 'cedar', 'marine');--> statement-breakpoint
CREATE TYPE "public"."fragrance_intensity" AS ENUM('LIGHT', 'MODERATE', 'BOLD');--> statement-breakpoint
CREATE TYPE "public"."fragrance_mood" AS ENUM('BRIGHT', 'CALM', 'CONFIDENT', 'MYSTERIOUS');--> statement-breakpoint
CREATE TYPE "public"."fragrance_occasion" AS ENUM('EVERYDAY', 'WORK', 'EVENING', 'SPECIAL');--> statement-breakpoint
CREATE TYPE "public"."publication" AS ENUM('DRAFT', 'PUBLISHED', 'ARCHIVED');--> statement-breakpoint
CREATE TYPE "public"."note_stage" AS ENUM('TOP', 'HEART', 'BASE');--> statement-breakpoint
CREATE TABLE "accords" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fragrance_accords" (
	"fragrance_id" uuid NOT NULL,
	"accord_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "fragrance_accords_fragrance_id_accord_id_pk" PRIMARY KEY("fragrance_id","accord_id"),
	CONSTRAINT "accord_position" UNIQUE("fragrance_id","position")
);
--> statement-breakpoint
CREATE TABLE "brands" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"slug" text NOT NULL,
	"story" text NOT NULL,
	"kind" "brand_kind" DEFAULT 'PARTNER' NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "brands_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "collections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"slug" text NOT NULL,
	"story" text NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "collections_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "fragrances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"slug" text NOT NULL,
	"story" text NOT NULL,
	"brand_id" uuid NOT NULL,
	"family" "fragrance_family" NOT NULL,
	"intensity" "fragrance_intensity" NOT NULL,
	"image_key" "bottle_image" NOT NULL,
	"moods" "fragrance_mood"[] NOT NULL,
	"occasions" "fragrance_occasion"[] NOT NULL,
	"status" "publication" DEFAULT 'DRAFT' NOT NULL,
	CONSTRAINT "fragrances_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "inventory" (
	"variant_id" uuid PRIMARY KEY NOT NULL,
	"on_hand" integer DEFAULT 0 NOT NULL,
	"low_stock_threshold" integer DEFAULT 5 NOT NULL,
	CONSTRAINT "stock_nonnegative" CHECK ("inventory"."on_hand" >= 0),
	CONSTRAINT "threshold_bounds" CHECK ("inventory"."low_stock_threshold" BETWEEN 0 AND 1000000)
);
--> statement-breakpoint
CREATE TABLE "fragrance_collections" (
	"fragrance_id" uuid NOT NULL,
	"collection_id" uuid NOT NULL,
	CONSTRAINT "fragrance_collections_fragrance_id_collection_id_pk" PRIMARY KEY("fragrance_id","collection_id")
);
--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"variant_id" uuid NOT NULL,
	"delta" integer NOT NULL,
	"balance_after" integer NOT NULL,
	"cause" text DEFAULT 'ADJUSTMENT' NOT NULL,
	"reason" text NOT NULL,
	"actor_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "adjustment_only" CHECK ("stock_movements"."cause" = 'ADJUSTMENT'),
	CONSTRAINT "movement_valid" CHECK ("stock_movements"."delta" <> 0 AND "stock_movements"."balance_after" >= 0)
);
--> statement-breakpoint
CREATE TABLE "notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fragrance_notes" (
	"fragrance_id" uuid NOT NULL,
	"note_id" uuid NOT NULL,
	"stage" "note_stage" NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "fragrance_notes_fragrance_id_note_id_stage_pk" PRIMARY KEY("fragrance_id","note_id","stage"),
	CONSTRAINT "note_position" UNIQUE("fragrance_id","stage","position")
);
--> statement-breakpoint
CREATE TABLE "variants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fragrance_id" uuid NOT NULL,
	"sku" text NOT NULL,
	"concentration" "concentration" NOT NULL,
	"size_ml" integer NOT NULL,
	"unit_price" integer NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "variants_sku_unique" UNIQUE("sku"),
	CONSTRAINT "sku_format" CHECK ("variants"."sku" ~ '^[A-Z0-9-]{3,48}$'),
	CONSTRAINT "size_bounds" CHECK ("variants"."size_ml" BETWEEN 1 AND 1000),
	CONSTRAINT "price_bounds" CHECK ("variants"."unit_price" BETWEEN 1 AND 100000000)
);
--> statement-breakpoint
ALTER TABLE "fragrance_accords" ADD CONSTRAINT "fragrance_accords_fragrance_id_fragrances_id_fk" FOREIGN KEY ("fragrance_id") REFERENCES "public"."fragrances"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fragrance_accords" ADD CONSTRAINT "fragrance_accords_accord_id_accords_id_fk" FOREIGN KEY ("accord_id") REFERENCES "public"."accords"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fragrances" ADD CONSTRAINT "fragrances_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_variant_id_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."variants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fragrance_collections" ADD CONSTRAINT "fragrance_collections_fragrance_id_fragrances_id_fk" FOREIGN KEY ("fragrance_id") REFERENCES "public"."fragrances"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fragrance_collections" ADD CONSTRAINT "fragrance_collections_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_variant_id_inventory_variant_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."inventory"("variant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fragrance_notes" ADD CONSTRAINT "fragrance_notes_fragrance_id_fragrances_id_fk" FOREIGN KEY ("fragrance_id") REFERENCES "public"."fragrances"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fragrance_notes" ADD CONSTRAINT "fragrance_notes_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "variants" ADD CONSTRAINT "variants_fragrance_id_fragrances_id_fk" FOREIGN KEY ("fragrance_id") REFERENCES "public"."fragrances"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "unique_accord_name" ON "accords" USING btree (lower(btrim("name")));--> statement-breakpoint
CREATE INDEX "accord_usage" ON "fragrance_accords" USING btree ("accord_id");--> statement-breakpoint
CREATE UNIQUE INDEX "one_house" ON "brands" USING btree ("kind") WHERE "brands"."kind" = 'HOUSE';--> statement-breakpoint
CREATE INDEX "catalog_visibility" ON "fragrances" USING btree ("status","brand_id","id");--> statement-breakpoint
CREATE INDEX "collection_members" ON "fragrance_collections" USING btree ("collection_id");--> statement-breakpoint
CREATE INDEX "variant_history" ON "stock_movements" USING btree ("variant_id","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "unique_note_name" ON "notes" USING btree (lower(btrim("name")));--> statement-breakpoint
CREATE INDEX "note_usage" ON "fragrance_notes" USING btree ("note_id");--> statement-breakpoint
CREATE UNIQUE INDEX "live_size" ON "variants" USING btree ("fragrance_id","concentration","size_ml") WHERE "variants"."archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX "live_price" ON "variants" USING btree ("fragrance_id","unit_price","id") WHERE "variants"."archived_at" IS NULL;
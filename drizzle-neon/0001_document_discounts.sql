ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "discount_type" text DEFAULT 'none' NOT NULL;
--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "discount_value" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "discount_type" text DEFAULT 'none' NOT NULL;
--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "discount_value" integer DEFAULT 0 NOT NULL;

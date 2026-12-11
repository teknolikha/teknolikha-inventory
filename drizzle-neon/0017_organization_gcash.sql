ALTER TABLE "organizations" ADD COLUMN "gcash_name" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "gcash_number" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "gcash_qr" text DEFAULT '' NOT NULL;

ALTER TABLE "invoices" ADD COLUMN "pickup_branch" text DEFAULT '' NOT NULL;
--> statement-breakpoint
UPDATE "invoices" SET "pickup_branch" = 'MARIKABAN';

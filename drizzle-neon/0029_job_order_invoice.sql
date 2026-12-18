ALTER TABLE "job_orders" ADD COLUMN "invoice_id" text;
--> statement-breakpoint
UPDATE "job_orders" AS j SET "invoice_id" = i."id" FROM "invoices" AS i
  WHERE j."invoice_id" IS NULL AND j."notes" = 'Created with invoice ' || i."number" AND j."organization_id" = i."organization_id";
--> statement-breakpoint
UPDATE "job_orders" AS j SET "invoice_id" = c."invoice_id" FROM "production_cards" AS c
  WHERE j."invoice_id" IS NULL AND c."job_order_id" = j."id" AND c."invoice_id" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "job_orders" AS o WHERE o."invoice_id" = c."invoice_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "job_orders_invoice_unique" ON "job_orders" USING btree ("invoice_id");

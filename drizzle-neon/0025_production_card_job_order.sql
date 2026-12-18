ALTER TABLE "production_cards" ADD COLUMN "job_order_id" text;
--> statement-breakpoint
CREATE UNIQUE INDEX "production_cards_job_order_unique" ON "production_cards" USING btree ("job_order_id");

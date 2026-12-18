ALTER TABLE "production_cards" ADD COLUMN "assigned_to" text;
--> statement-breakpoint
ALTER TABLE "production_cards" ADD COLUMN "assigned_by" text;
--> statement-breakpoint
ALTER TABLE "production_cards" ADD COLUMN "assigned_at" timestamp with time zone;
--> statement-breakpoint
CREATE INDEX "production_cards_assignee_idx" ON "production_cards" USING btree ("assigned_to","assigned_at");

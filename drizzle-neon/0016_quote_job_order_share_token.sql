ALTER TABLE "quotes" ADD COLUMN "share_token" text;
--> statement-breakpoint
CREATE UNIQUE INDEX "quotes_share_token_unique" ON "quotes" ("share_token");
--> statement-breakpoint
ALTER TABLE "job_orders" ADD COLUMN "share_token" text;
--> statement-breakpoint
CREATE UNIQUE INDEX "job_orders_share_token_unique" ON "job_orders" ("share_token");

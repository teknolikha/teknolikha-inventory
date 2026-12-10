ALTER TABLE "invoices" ADD COLUMN "share_token" text;
--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_share_token_unique" ON "invoices" ("share_token");

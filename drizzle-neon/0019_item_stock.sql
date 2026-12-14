ALTER TABLE "items" ADD COLUMN "tracks_stock" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "stock_quantity" integer DEFAULT 0 NOT NULL;

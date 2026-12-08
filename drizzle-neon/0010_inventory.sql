CREATE TABLE "inventory_items" (
  "id" text PRIMARY KEY,
  "organization_id" text NOT NULL,
  "name" text NOT NULL,
  "category" text NOT NULL DEFAULT '',
  "unit" text NOT NULL DEFAULT 'pcs',
  "quantity" double precision NOT NULL DEFAULT 0,
  "low_stock" double precision NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE "inventory_movements" (
  "id" text PRIMARY KEY,
  "item_id" text NOT NULL REFERENCES "inventory_items"("id") ON DELETE CASCADE,
  "change" double precision NOT NULL,
  "note" text NOT NULL DEFAULT '',
  "actor_name" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

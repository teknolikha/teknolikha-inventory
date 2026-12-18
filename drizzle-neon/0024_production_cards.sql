CREATE TABLE "production_cards" (
  "id" text PRIMARY KEY NOT NULL,
  "organization_id" text NOT NULL,
  "customer_id" text NOT NULL,
  "invoice_id" text,
  "details" text DEFAULT '' NOT NULL,
  "stage" text DEFAULT 'Queued' NOT NULL,
  "created_by" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "production_cards_org_idx" ON "production_cards" USING btree ("organization_id","created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "production_cards_invoice_unique" ON "production_cards" USING btree ("invoice_id");

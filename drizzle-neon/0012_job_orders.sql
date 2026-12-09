CREATE TABLE "job_orders" (
  "id" text PRIMARY KEY,
  "organization_id" text NOT NULL,
  "customer_id" text NOT NULL,
  "subject" text NOT NULL,
  "pickup_date" text NOT NULL DEFAULT '',
  "notes" text NOT NULL DEFAULT '',
  "columns" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "rows" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "created_by" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

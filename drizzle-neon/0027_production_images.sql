CREATE TABLE "production_images" (
  "id" text PRIMARY KEY NOT NULL,
  "organization_id" text NOT NULL,
  "mime_type" text NOT NULL,
  "data" text NOT NULL,
  "created_by" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

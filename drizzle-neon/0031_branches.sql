CREATE TABLE "branches" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "branches_name_unique" ON "branches" USING btree ("organization_id","name");
--> statement-breakpoint
INSERT INTO "branches" ("id", "organization_id", "name") VALUES ('marikaban', 'teknolikha', 'MARIKABAN'), ('talisay', 'teknolikha', 'TALISAY');
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "branch_id" text;
--> statement-breakpoint
UPDATE "users" SET "branch_id" = CASE WHEN upper("name") = 'P.A CABRERA' THEN 'talisay' ELSE 'marikaban' END;

ALTER TABLE "job_orders" ADD COLUMN "number" integer;
--> statement-breakpoint
UPDATE "job_orders" AS j SET "number" = n.rn
FROM (SELECT "id", row_number() OVER (ORDER BY "created_at", "id") AS rn FROM "job_orders") AS n
WHERE j."id" = n."id";
--> statement-breakpoint
CREATE SEQUENCE "job_orders_number_seq" OWNED BY "job_orders"."number";
--> statement-breakpoint
SELECT setval('job_orders_number_seq', COALESCE((SELECT max("number") FROM "job_orders"), 0) + 1, false);
--> statement-breakpoint
ALTER TABLE "job_orders" ALTER COLUMN "number" SET DEFAULT nextval('job_orders_number_seq');
--> statement-breakpoint
ALTER TABLE "job_orders" ALTER COLUMN "number" SET NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX "job_orders_org_number" ON "job_orders" ("organization_id", "number");

ALTER TABLE "job_orders" ADD COLUMN "status" text NOT NULL DEFAULT 'for_approval';
--> statement-breakpoint
ALTER TABLE "job_orders" ALTER COLUMN "subject" SET DEFAULT '';

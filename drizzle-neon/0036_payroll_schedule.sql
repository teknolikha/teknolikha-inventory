ALTER TABLE "payroll_staff" ADD COLUMN "position" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "payroll_staff" ADD COLUMN "schedule" text DEFAULT 'half' NOT NULL;
--> statement-breakpoint
ALTER TABLE "payslips" ADD COLUMN "position" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "payslips" ADD COLUMN "schedule" text DEFAULT 'half' NOT NULL;

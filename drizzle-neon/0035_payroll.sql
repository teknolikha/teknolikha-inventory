CREATE TABLE "payroll_staff" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"user_id" text,
	"pay_type" text NOT NULL,
	"rate" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "payroll_staff_user_unique" ON "payroll_staff" ("user_id");
--> statement-breakpoint
CREATE TABLE "payroll_advances" (
	"id" text PRIMARY KEY NOT NULL,
	"staff_id" text NOT NULL REFERENCES "payroll_staff"("id"),
	"day" text NOT NULL,
	"amount" integer NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "payroll_advances_staff_idx" ON "payroll_advances" ("staff_id");
--> statement-breakpoint
CREATE TABLE "payslips" (
	"id" text PRIMARY KEY NOT NULL,
	"staff_id" text NOT NULL REFERENCES "payroll_staff"("id"),
	"staff_name" text NOT NULL,
	"period_start" text NOT NULL,
	"period_end" text NOT NULL,
	"payday" text NOT NULL,
	"paid_on" text NOT NULL,
	"pay_type" text NOT NULL,
	"rate" integer NOT NULL,
	"days" real DEFAULT 0 NOT NULL,
	"basic" integer NOT NULL,
	"overtime" integer NOT NULL,
	"bonus" integer NOT NULL,
	"deductions" integer NOT NULL,
	"advance" integer NOT NULL,
	"net" integer NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"expense_id" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "payslips_period_unique" ON "payslips" ("staff_id","period_start");

CREATE TABLE "weekly_closings" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"branch_id" text NOT NULL,
	"week_end" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"closed_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "weekly_closings_week_unique" ON "weekly_closings" ("organization_id","branch_id","week_end");
--> statement-breakpoint
CREATE TABLE "weekly_closing_lines" (
	"closing_id" text NOT NULL REFERENCES "weekly_closings"("id") ON DELETE CASCADE,
	"user_id" text NOT NULL,
	"user_name" text NOT NULL,
	"opening" integer NOT NULL,
	"cash_received" integer NOT NULL,
	"other_received" integer NOT NULL,
	"expenses" integer NOT NULL,
	"handed_over" integer NOT NULL,
	CONSTRAINT "weekly_closing_lines_pk" PRIMARY KEY("closing_id","user_id")
);

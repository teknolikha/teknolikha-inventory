CREATE TABLE "daily_runs" (
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"day" text NOT NULL,
	"ran_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "daily_runs_pk" PRIMARY KEY("organization_id","name","day")
);

ALTER TABLE invoices ADD COLUMN order_progress text NOT NULL DEFAULT 'Untracked',
  ADD COLUMN order_source text NOT NULL DEFAULT 'Unspecified', ADD COLUMN pickup_date text NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE TABLE archived_years (organization_id text NOT NULL, year integer NOT NULL, PRIMARY KEY (organization_id, year));

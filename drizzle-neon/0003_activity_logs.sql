CREATE TABLE activity_logs (
  id text PRIMARY KEY, organization_id text NOT NULL, actor_id text NOT NULL,
  actor_name text NOT NULL, action text NOT NULL, reference text NOT NULL,
  amount integer, created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX activity_logs_org_date ON activity_logs (organization_id, created_at, id);

CREATE TABLE messenger_messages (
  id text PRIMARY KEY,
  page_id text NOT NULL,
  contact_id text NOT NULL,
  body text NOT NULL,
  direction text NOT NULL,
  state text NOT NULL,
  actor_id text,
  actor_name text,
  sent_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX messenger_thread_time ON messenger_messages (page_id, contact_id, sent_at);

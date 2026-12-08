ALTER TABLE organizations ADD COLUMN pdf_templates jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE "invoices" ADD COLUMN "stock_deducted" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
UPDATE "invoices" AS i SET "stock_deducted" = s.deducted
FROM (
  SELECT l.invoice_id, jsonb_object_agg(l.item_id, l.pieces) AS deducted
  FROM (
    SELECT invoice_id, item_id, round(sum(quantity))::int AS pieces
    FROM "invoice_items" WHERE item_id IS NOT NULL GROUP BY invoice_id, item_id
  ) AS l
  GROUP BY l.invoice_id
) AS s
WHERE s.invoice_id = i.id AND i.status NOT IN ('draft', 'void');

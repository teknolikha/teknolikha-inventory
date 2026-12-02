ALTER TABLE customers ADD COLUMN rewards_active boolean NOT NULL DEFAULT false,
  ADD COLUMN rewards_eligible_cents bigint NOT NULL DEFAULT 0,
  ADD COLUMN rewards_spent integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE invoices ADD COLUMN reward_discount integer NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE FUNCTION earn_payment_rewards() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE customers SET rewards_eligible_cents = rewards_eligible_cents + NEW.amount
    WHERE rewards_active AND id = (SELECT customer_id FROM invoices WHERE id = NEW.invoice_id);
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER earn_payment_rewards AFTER INSERT ON payments
  FOR EACH ROW EXECUTE FUNCTION earn_payment_rewards();
--> statement-breakpoint
CREATE FUNCTION redeem_rewards(invoice_key text, org_key text, customer_key text, points integer, previous_credit integer)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE bill invoices%ROWTYPE;
BEGIN
  SELECT * INTO bill FROM invoices WHERE id = invoice_key AND organization_id = org_key
    AND customer_id = customer_key FOR UPDATE;
  IF NOT FOUND OR bill.status NOT IN ('sent','overdue','partially_paid') THEN
    RETURN 'Choose an issued invoice with an outstanding balance.';
  END IF;
  IF points IS NULL OR points < 100 OR points % 100 <> 0 OR points::bigint * 100 > bill.total - bill.paid_amount THEN
    RETURN 'Redeem in blocks of 100 points within the invoice balance.';
  END IF;
  IF previous_credit IS DISTINCT FROM bill.reward_discount THEN RETURN 'Invoice changed. Refresh before redeeming again.'; END IF;
  UPDATE customers SET rewards_spent = rewards_spent + points WHERE id = bill.customer_id
    AND organization_id = org_key AND rewards_active AND rewards_eligible_cents / 10000 - rewards_spent >= points;
  IF NOT FOUND THEN RETURN 'This customer needs active Rewards and sufficient points.'; END IF;
  UPDATE invoices SET reward_discount = reward_discount + points * 100, total = total - points * 100,
    status = CASE WHEN total - points * 100 = paid_amount THEN 'paid' ELSE status END, updated_at = now()
    WHERE id = bill.id;
  RETURN 'ok';
END $$;
--> statement-breakpoint
CREATE FUNCTION protect_reward_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.customer_id <> OLD.customer_id AND (OLD.paid_amount > 0 OR OLD.reward_discount > 0) THEN
    RAISE EXCEPTION 'Invoices with payments or rewards must keep their original customer.';
  END IF;
  IF OLD.reward_discount > 0 AND NEW.reward_discount = OLD.reward_discount THEN
    IF NEW.status = 'void' THEN
      UPDATE customers SET rewards_spent = rewards_spent - OLD.reward_discount / 100 WHERE id = OLD.customer_id;
      NEW.total := NEW.total + OLD.reward_discount;
      NEW.reward_discount := 0;
    ELSIF NEW.status = 'draft' OR NEW.total < NEW.paid_amount OR NEW.total IS DISTINCT FROM
      (NEW.subtotal - CASE NEW.discount_type WHEN 'amount' THEN NEW.discount_value
        WHEN 'percent' THEN round(NEW.subtotal::numeric * NEW.discount_value / 10000)::integer ELSE 0 END - NEW.reward_discount) THEN
      RAISE EXCEPTION 'Refresh the invoice to include the existing rewards discount.';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER protect_reward_invoice BEFORE UPDATE ON invoices
  FOR EACH ROW EXECUTE FUNCTION protect_reward_invoice();

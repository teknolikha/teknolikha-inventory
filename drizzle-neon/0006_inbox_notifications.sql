CREATE FUNCTION notify_teknolikha_inbox() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('teknolikha_inbox', NEW.page_id);
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER messenger_inbox_changed
AFTER INSERT OR UPDATE OF state, actor_name ON messenger_messages
FOR EACH ROW EXECUTE FUNCTION notify_teknolikha_inbox();

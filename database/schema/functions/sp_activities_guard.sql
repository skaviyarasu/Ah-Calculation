-- atlas:import ../tables/sp_activities.sql
-- atlas:import ../tables/sp_leads.sql
-- atlas:import ../tables/sp_goals.sql

-- create "sp_activities_guard" function
CREATE FUNCTION "sp_activities_guard" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_reason text := NULLIF(btrim(current_setting('sp.reschedule_reason', true)), '');
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- a lead deleted with its activities (cascade) is not refused
    IF pg_trigger_depth() = 1 AND OLD.kind = 'admin_comment' THEN
      RAISE EXCEPTION 'The admin''s comment stays: reply to it (Done) to close it.' USING ERRCODE = 'check_violation';
    END IF;
    IF pg_trigger_depth() = 1 AND (OLD.status <> 'planned' OR OLD.reschedules > 0) THEN
      RAISE EXCEPTION 'Only a planned activity that was never moved can be removed: mark it done or cancelled instead.' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = NEW.lead_id AND l.owner_id = NEW.owner_id) THEN
    RAISE EXCEPTION 'An activity can only be on the salesperson''s own lead.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.goal_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM sp_goals g WHERE g.id = NEW.goal_id AND g.lead_id = NEW.lead_id AND g.owner_id = NEW.owner_id) THEN
    RAISE EXCEPTION 'The goal must be the salesperson''s goal on the same lead.' USING ERRCODE = 'check_violation';
  END IF;
  NEW.title := NULLIF(btrim(NEW.title), '');
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'planned' THEN
      RAISE EXCEPTION 'A new activity starts as planned.' USING ERRCODE = 'check_violation';
    END IF;
    -- KAN-262: only sp_send_lead_comment makes an admin's comment
    IF (NEW.kind = 'admin_comment' OR NEW.sent_by IS NOT NULL OR NEW.comment IS NOT NULL) AND coalesce(current_setting('sp.sending_comment', true), '') <> 'on' THEN
      RAISE EXCEPTION 'Only the sales admin sends a comment on a lead.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.reschedules := 0;
    NEW.closed_at := NULL;
    RETURN NEW;
  END IF;
  IF (NEW.owner_id, NEW.lead_id, NEW.created_at) IS DISTINCT FROM (OLD.owner_id, OLD.lead_id, OLD.created_at) THEN
    RAISE EXCEPTION 'The salesperson and lead of an activity cannot be changed.' USING ERRCODE = 'check_violation';
  END IF;
  -- KAN-262: an admin's comment keeps its kind, text and sender, and is closed only by a reply
  IF (NEW.kind = 'admin_comment') <> (OLD.kind = 'admin_comment') OR (NEW.sent_by, NEW.comment) IS DISTINCT FROM (OLD.sent_by, OLD.comment) THEN
    RAISE EXCEPTION 'The admin''s comment cannot be changed.' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.kind = 'admin_comment' AND OLD.status = 'planned' AND NEW.status = 'cancelled' THEN
    RAISE EXCEPTION 'The admin''s comment cannot be cancelled: reply to it (Done).' USING ERRCODE = 'check_violation';
  END IF;
  -- a closed activity keeps everything; only its goal link may be cleared (goal removed)
  IF OLD.status <> 'planned' AND ((NEW.status, NEW.outcome, NEW.due_on, NEW.kind, NEW.title) IS DISTINCT FROM (OLD.status, OLD.outcome, OLD.due_on, OLD.kind, OLD.title)
      OR (NEW.goal_id IS NOT NULL AND NEW.goal_id IS DISTINCT FROM OLD.goal_id)) THEN
    RAISE EXCEPTION 'The activity is % and cannot change.', OLD.status USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.due_on IS DISTINCT FROM OLD.due_on THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'Give a reason to move the activity to another date.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.reschedules := OLD.reschedules + 1;
  ELSE
    NEW.reschedules := OLD.reschedules;
  END IF;
  IF NEW.status <> 'planned' AND OLD.status = 'planned' THEN
    NEW.outcome := NULLIF(btrim(NEW.outcome), '');
    NEW.closed_at := timezone('utc'::text, now());
  ELSIF NEW.status = 'planned' THEN
    NEW.outcome := NULL;
    NEW.closed_at := NULL;
  ELSE
    NEW.closed_at := OLD.closed_at;
  END IF;
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

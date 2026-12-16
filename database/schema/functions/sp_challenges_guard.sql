-- atlas:import is_current_user_admin.sql
-- atlas:import ../tables/sp_challenges.sql
-- atlas:import ../tables/sp_leads.sql

-- create "sp_challenges_guard" function
CREATE FUNCTION "sp_challenges_guard" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_admin boolean := is_current_user_admin();
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF pg_trigger_depth() = 1 AND OLD.raised AND NOT v_admin THEN
      RAISE EXCEPTION 'A challenge raised to the admin cannot be removed: mark it resolved.' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = NEW.lead_id AND l.owner_id = NEW.owner_id) THEN
    RAISE EXCEPTION 'A challenge can only be on the salesperson''s own lead.' USING ERRCODE = 'check_violation';
  END IF;
  NEW.detail := btrim(NEW.detail);
  IF TG_OP = 'INSERT' THEN
    NEW.admin_reply := NULL; NEW.replied_by := NULL; NEW.replied_at := NULL;
    NEW.status := 'open'; NEW.resolved_by := NULL; NEW.resolved_at := NULL;
    NEW.raised_at := CASE WHEN NEW.raised THEN timezone('utc'::text, now()) END;
    RETURN NEW;
  END IF;
  IF (NEW.owner_id, NEW.lead_id, NEW.created_at) IS DISTINCT FROM (OLD.owner_id, OLD.lead_id, OLD.created_at) THEN
    RAISE EXCEPTION 'The salesperson and lead of a challenge cannot be changed.' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.raised AND NOT NEW.raised THEN
    RAISE EXCEPTION 'A raised challenge stays raised.' USING ERRCODE = 'check_violation';
  END IF;
  NEW.raised_at := CASE WHEN NEW.raised AND NOT OLD.raised THEN timezone('utc'::text, now()) ELSE OLD.raised_at END;
  IF NEW.admin_reply IS DISTINCT FROM OLD.admin_reply THEN
    IF NOT v_admin THEN
      RAISE EXCEPTION 'Only the admin replies to a challenge.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.admin_reply := NULLIF(btrim(NEW.admin_reply), '');
    NEW.replied_by := auth.uid();
    NEW.replied_at := timezone('utc'::text, now());
  ELSE
    NEW.replied_by := OLD.replied_by;
    NEW.replied_at := OLD.replied_at;
  END IF;
  IF (NEW.kind, NEW.detail) IS DISTINCT FROM (OLD.kind, OLD.detail) AND (OLD.status = 'resolved' OR NEW.owner_id IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'Only the salesperson changes an open challenge.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.resolved_by := CASE WHEN NEW.status = 'resolved' THEN auth.uid() END;
    NEW.resolved_at := CASE WHEN NEW.status = 'resolved' THEN timezone('utc'::text, now()) END;
  ELSE
    NEW.resolved_by := OLD.resolved_by;
    NEW.resolved_at := OLD.resolved_at;
  END IF;
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

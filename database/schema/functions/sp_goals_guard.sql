-- atlas:import ../tables/sp_goals.sql
-- atlas:import ../tables/sp_goal_plans.sql
-- atlas:import ../tables/sp_leads.sql

-- create "sp_goals_guard" function
CREATE FUNCTION "sp_goals_guard" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_row sp_goals%ROWTYPE;
  v_status text;
BEGIN
  v_row := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  IF TG_OP = 'UPDATE' AND (NEW.owner_id, NEW.month) IS DISTINCT FROM (OLD.owner_id, OLD.month) THEN
    RAISE EXCEPTION 'A goal cannot move to another month or salesperson.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT status INTO v_status FROM sp_goal_plans WHERE owner_id = v_row.owner_id AND month = v_row.month;
  IF v_status IS NOT NULL AND v_status NOT IN ('draft', 'sent_back') THEN
    RAISE EXCEPTION 'The plan is % : reopen it to change goals.', v_status USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP <> 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = NEW.lead_id AND l.owner_id = NEW.owner_id) THEN
      RAISE EXCEPTION 'A goal can only be set on the salesperson''s own lead.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
  END IF;
  RETURN OLD;
END;
$$;

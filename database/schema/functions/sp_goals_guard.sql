-- atlas:import sp_is_sales_admin.sql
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
  -- KAN-273: the admin's decision (sp_decide_added_goal) and a reopened plan (sp_goal_plans_log) set added_status
  IF TG_OP = 'UPDATE' AND coalesce(current_setting('sp.setting_added', true), '') = 'on' THEN
    RETURN NEW;
  END IF;
  SELECT status INTO v_status FROM sp_goal_plans WHERE owner_id = v_row.owner_id AND month = v_row.month;
  IF v_status = 'submitted' THEN
    RAISE EXCEPTION 'The plan is waiting for approval: reopen it to change goals.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_status = 'approved' AND TG_OP <> 'INSERT' THEN
    IF coalesce(OLD.added_status, 'approved') = 'approved' THEN
      RAISE EXCEPTION 'This goal is approved: reopen the plan to change it.' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = NEW.lead_id AND l.owner_id = NEW.owner_id) THEN
      RAISE EXCEPTION 'A goal can only be set on the salesperson''s own lead.' USING ERRCODE = 'check_violation';
    END IF;
    -- KAN-273: a goal added to (or changed in) an approved plan waits for the admin; an admin's own counts at once
    NEW.added_status := CASE WHEN v_status = 'approved' THEN CASE WHEN sp_is_sales_admin() THEN 'approved' ELSE 'waiting' END END;
    NEW.added_comment := NULL;
    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
  END IF;
  RETURN OLD;
END;
$$;

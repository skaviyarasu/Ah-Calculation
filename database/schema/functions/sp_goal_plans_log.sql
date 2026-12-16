-- atlas:import ../tables/sp_goal_plan_events.sql
-- atlas:import ../tables/sp_goals.sql

-- create "sp_goal_plans_log" function
CREATE FUNCTION "sp_goal_plans_log" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO sp_goal_plan_events (owner_id, month, from_status, to_status, comment, goals, goal_kwh, changed_by)
    SELECT NEW.owner_id, NEW.month, CASE WHEN TG_OP = 'UPDATE' THEN OLD.status END, NEW.status,
           CASE WHEN NEW.status IN ('approved', 'sent_back') THEN NEW.admin_comment END,
           count(g.id), COALESCE(sum(g.goal_kwh), 0), auth.uid()
      FROM sp_goals g WHERE g.owner_id = NEW.owner_id AND g.month = NEW.month;
  END IF;
  RETURN NULL;
END;
$$;

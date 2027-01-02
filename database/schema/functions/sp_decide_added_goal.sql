-- atlas:import sp_is_sales_admin.sql
-- atlas:import sp_goals_guard.sql
-- atlas:import ../tables/sp_goals.sql
-- atlas:import ../tables/sp_goal_plans.sql
-- atlas:import ../tables/sp_goal_plan_events.sql
-- atlas:import ../tables/sp_leads.sql

-- create "sp_decide_added_goal" function
CREATE FUNCTION "sp_decide_added_goal" ("p_goal_id" uuid, "p_approve" boolean, "p_comment" text DEFAULT NULL, "p_seen_at" timestamptz DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_goal sp_goals%ROWTYPE;
  v_lead text;
  v_comment text := NULLIF(btrim(p_comment), '');
BEGIN
  IF NOT sp_is_sales_admin() THEN
    RAISE EXCEPTION 'Only the sales admin approves a goal.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_approve IS NULL THEN
    RAISE EXCEPTION 'Approve or decline the goal.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT * INTO v_goal FROM sp_goals WHERE id = p_goal_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The goal was removed: open the plan again.' USING ERRCODE = 'no_data_found';
  END IF;
  -- the plan row is locked too, so it cannot be reopened in between
  PERFORM 1 FROM sp_goal_plans WHERE owner_id = v_goal.owner_id AND month = v_goal.month AND status = 'approved' FOR SHARE;
  IF NOT FOUND OR v_goal.added_status IS DISTINCT FROM 'waiting' THEN
    RAISE EXCEPTION 'This goal is not waiting for approval any more: open the plan again.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_seen_at IS NOT NULL AND p_seen_at IS DISTINCT FROM v_goal.updated_at THEN
    RAISE EXCEPTION 'The goal was changed after you opened it: open the plan again.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT p_approve AND v_comment IS NULL THEN
    RAISE EXCEPTION 'Type why the goal is declined.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM set_config('sp.setting_added', 'on', true);
  UPDATE sp_goals SET added_status = CASE WHEN p_approve THEN 'approved' ELSE 'declined' END, added_comment = v_comment WHERE id = p_goal_id;
  PERFORM set_config('sp.setting_added', 'off', true);
  SELECT name INTO v_lead FROM sp_leads WHERE id = v_goal.lead_id;
  INSERT INTO sp_goal_plan_events (owner_id, month, from_status, to_status, comment, goals, goal_kwh, changed_by)
  SELECT v_goal.owner_id, v_goal.month, 'approved', 'approved',
         'Added goal ' || CASE WHEN p_approve THEN 'approved' ELSE 'declined' END || ': ' || coalesce(v_lead, 'lead') || coalesce(' - ' || v_comment, ''),
         count(g.id), COALESCE(sum(g.goal_kwh), 0), auth.uid()
    FROM sp_goals g WHERE g.owner_id = v_goal.owner_id AND g.month = v_goal.month AND coalesce(g.added_status, 'approved') = 'approved';
END;
$$;
-- set comment to function: "sp_decide_added_goal"
COMMENT ON FUNCTION "sp_decide_added_goal" IS 'KAN-273: the sales admin approves or declines (with a reason) a goal added after the month''s plan was approved; kept in the plan history. p_seen_at = updated_at of the goal the admin looked at, so a goal changed meanwhile is not approved unseen.';

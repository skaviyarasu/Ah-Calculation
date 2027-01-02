-- KAN-273: a salesperson adds goals after the month's plan was approved. Each added goal waits for the sales admin,
-- who approves or declines it on its own; goals already approved stay locked and keep counting. Existing goals and
-- plans are unchanged (added_status null = part of the plan). Run before the app is deployed: the app reads the new columns.

ALTER TABLE "sp_goals"
  ADD COLUMN "added_status" text NULL,
  ADD COLUMN "added_comment" text NULL,
  ADD CONSTRAINT "sp_goals_added_status_check" CHECK (added_status = ANY (ARRAY['waiting'::text, 'approved'::text, 'declined'::text])),
  ADD CONSTRAINT "sp_goals_added_comment_check" CHECK (((added_comment IS NULL) OR (length(added_comment) <= 300)) AND ((added_status IS DISTINCT FROM 'declined'::text) OR ((added_comment IS NOT NULL) AND (length(btrim(added_comment)) >= 1))));
COMMENT ON TABLE "sp_goals" IS 'A goal on one of the salesperson''s leads for a month: kWh, revenue before GST, close-by date in the month (KAN-146). Changes only while the month''s plan is a draft or sent back. KAN-263: set from battery models (lines: pack, chemistry, V, Ah, quantity as chosen) and the warranty sold; kWh and price-list revenue worked out from them. Goals without lines had their kWh typed. KAN-273: added_status = a goal added after the plan was approved (waiting, approved or declined by the admin, with the reason in added_comment); null = part of the plan. Waiting and declined goals do not count and can still change.';

-- goals: locked while the plan waits for approval; in an approved plan only added goals not yet approved can change
CREATE OR REPLACE FUNCTION "sp_goals_guard" () RETURNS trigger LANGUAGE plpgsql AS $$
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

-- plan history, and a reopened plan takes in the added goals
CREATE OR REPLACE FUNCTION "sp_goal_plans_log" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO sp_goal_plan_events (owner_id, month, from_status, to_status, comment, goals, goal_kwh, changed_by)
    SELECT NEW.owner_id, NEW.month, CASE WHEN TG_OP = 'UPDATE' THEN OLD.status END, NEW.status,
           CASE WHEN NEW.status IN ('approved', 'sent_back') THEN NEW.admin_comment END,
           count(g.id), COALESCE(sum(g.goal_kwh), 0), auth.uid()
      FROM sp_goals g WHERE g.owner_id = NEW.owner_id AND g.month = NEW.month;
  END IF;
  -- KAN-273: a reopened plan takes in the goals added after it was approved
  IF TG_OP = 'UPDATE' AND NEW.status = 'draft' AND OLD.status = 'approved' THEN
    PERFORM set_config('sp.setting_added', 'on', true);
    UPDATE sp_goals SET added_status = NULL, added_comment = NULL WHERE owner_id = NEW.owner_id AND month = NEW.month AND added_status IS NOT NULL;
    PERFORM set_config('sp.setting_added', 'off', true);
  END IF;
  RETURN NULL;
END;
$$;

-- the admin decides one added goal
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
COMMENT ON FUNCTION "sp_decide_added_goal" IS 'KAN-273: the sales admin approves or declines (with a reason) a goal added after the month''s plan was approved; kept in the plan history. p_seen_at = updated_at of the goal the admin looked at, so a goal changed meanwhile is not approved unseen.';

REVOKE ALL ON FUNCTION sp_decide_added_goal(uuid, boolean, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sp_decide_added_goal(uuid, boolean, text, timestamptz) TO authenticated, service_role;

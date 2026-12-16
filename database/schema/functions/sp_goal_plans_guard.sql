-- atlas:import is_current_user_admin.sql
-- atlas:import sp_is_salesperson.sql
-- atlas:import ../tables/sp_goals.sql

-- create "sp_goal_plans_guard" function
CREATE FUNCTION "sp_goal_plans_guard" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_admin boolean := is_current_user_admin();
  v_owner boolean := NEW.owner_id = auth.uid();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT sp_is_salesperson(NEW.owner_id) THEN
      RAISE EXCEPTION 'A goal plan can only belong to a salesperson.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.status := 'draft';
    NEW.admin_comment := NULL;
    NEW.submitted_at := NULL;
    NEW.decided_by := NULL;
    NEW.decided_at := NULL;
    RETURN NEW;
  END IF;
  IF (NEW.owner_id, NEW.month, NEW.created_at) IS DISTINCT FROM (OLD.owner_id, OLD.month, OLD.created_at) THEN
    RAISE EXCEPTION 'The salesperson and month of a plan cannot be changed.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'submitted' AND OLD.status IN ('draft', 'sent_back') AND v_owner THEN
      IF NOT EXISTS (SELECT 1 FROM sp_goals g WHERE g.owner_id = NEW.owner_id AND g.month = NEW.month) THEN
        RAISE EXCEPTION 'Add at least one goal before submitting the plan.' USING ERRCODE = 'check_violation';
      END IF;
      NEW.submitted_at := timezone('utc'::text, now());
      NEW.admin_comment := OLD.admin_comment;
    ELSIF NEW.status = 'draft' AND OLD.status IN ('submitted', 'approved') AND v_owner THEN
      NULL; -- reopened: needs approval again
    ELSIF NEW.status IN ('approved', 'sent_back') AND OLD.status = 'submitted' AND v_admin THEN
      NEW.decided_by := auth.uid();
      NEW.decided_at := timezone('utc'::text, now());
      IF NEW.status = 'approved' THEN
        NEW.admin_comment := NULLIF(btrim(NEW.admin_comment), '');
      END IF;
    ELSE
      RAISE EXCEPTION 'A plan cannot go from % to % (the salesperson submits or reopens; the admin approves or sends back a submitted plan).', OLD.status, NEW.status USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF NEW.admin_comment IS DISTINCT FROM OLD.admin_comment AND NOT v_admin THEN
    RAISE EXCEPTION 'Only the admin comments on a plan.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT v_admin THEN
    NEW.decided_by := OLD.decided_by;
    NEW.decided_at := OLD.decided_at;
  END IF;
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

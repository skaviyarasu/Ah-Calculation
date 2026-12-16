-- KAN-146: "Plan my month". A salesperson turns the month's kWh / revenue target into SMART goals on their own
-- leads (kWh, revenue before GST, close-by date in the month; a dealer goal is that month's reorder), then
-- submits the plan; the admin approves it or sends it back with a comment. Goals can change only while the plan
-- is a draft or sent back; the salesperson may reopen a submitted or approved plan (it needs approval again).
-- Every submit / approve / send back / reopen is kept. Goals count on the dashboard only once approved.

-- create "sp_goal_plans" table
CREATE TABLE "sp_goal_plans" (
  "owner_id" uuid NOT NULL DEFAULT auth.uid(),
  "month" date NOT NULL,
  "status" text NOT NULL DEFAULT 'draft',
  "admin_comment" text NULL,
  "submitted_at" timestamptz NULL,
  "decided_by" uuid NULL,
  "decided_at" timestamptz NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("owner_id", "month"),
  CONSTRAINT "sp_goal_plans_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_goal_plans_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_goal_plans_month_check" CHECK (month = (date_trunc('month'::text, (month)::timestamp without time zone))::date),
  CONSTRAINT "sp_goal_plans_status_check" CHECK (status = ANY (ARRAY['draft'::text, 'submitted'::text, 'approved'::text, 'sent_back'::text])),
  CONSTRAINT "sp_goal_plans_admin_comment_check" CHECK (((status <> 'sent_back'::text) OR ((admin_comment IS NOT NULL) AND (length(btrim(admin_comment)) >= 1))) AND ((admin_comment IS NULL) OR (length(admin_comment) <= 500)))
);
COMMENT ON TABLE "sp_goal_plans" IS 'A salesperson''s goal plan for a month: draft, submitted, approved or sent back (with the admin''s comment). Goals count only once approved (KAN-146).';
ALTER TABLE "sp_goal_plans" ENABLE ROW LEVEL SECURITY;

-- create "sp_goals" table
CREATE TABLE "sp_goals" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "owner_id" uuid NOT NULL DEFAULT auth.uid(),
  "month" date NOT NULL,
  "lead_id" uuid NOT NULL,
  "goal_kwh" numeric(12,3) NOT NULL,
  "goal_revenue" numeric(14,2) NOT NULL,
  "close_by" date NOT NULL,
  "note" text NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_goals_owner_id_month_lead_id_key" UNIQUE ("owner_id", "month", "lead_id"),
  CONSTRAINT "sp_goals_plan_fkey" FOREIGN KEY ("owner_id", "month") REFERENCES "sp_goal_plans" ("owner_id", "month") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_goals_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "sp_leads" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_goals_goal_kwh_check" CHECK (goal_kwh > (0)::numeric),
  CONSTRAINT "sp_goals_goal_revenue_check" CHECK (goal_revenue >= (0)::numeric),
  CONSTRAINT "sp_goals_close_by_check" CHECK ((close_by >= month) AND (close_by < (month + '1 mon'::interval))),
  CONSTRAINT "sp_goals_note_check" CHECK (length(note) <= 300)
);
CREATE INDEX "sp_goals_lead_id_idx" ON "sp_goals" ("lead_id");
COMMENT ON TABLE "sp_goals" IS 'A goal on one of the salesperson''s leads for a month: kWh, revenue before GST, close-by date in the month (KAN-146). Changes only while the month''s plan is a draft or sent back.';
ALTER TABLE "sp_goals" ENABLE ROW LEVEL SECURITY;

-- create "sp_goal_plan_events" table
CREATE TABLE "sp_goal_plan_events" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "owner_id" uuid NOT NULL,
  "month" date NOT NULL,
  "from_status" text NULL,
  "to_status" text NOT NULL,
  "comment" text NULL,
  "goals" integer NOT NULL DEFAULT 0,
  "goal_kwh" numeric(14,3) NOT NULL DEFAULT 0,
  "changed_by" uuid NULL,
  "changed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_goal_plan_events_plan_fkey" FOREIGN KEY ("owner_id", "month") REFERENCES "sp_goal_plans" ("owner_id", "month") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_goal_plan_events_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
CREATE INDEX "sp_goal_plan_events_owner_id_month_idx" ON "sp_goal_plan_events" ("owner_id", "month");
COMMENT ON TABLE "sp_goal_plan_events" IS 'Every status change of a goal plan with the goals and kWh at that moment, written by a trigger, add-only (KAN-146).';
ALTER TABLE "sp_goal_plan_events" ENABLE ROW LEVEL SECURITY;

-- create "sp_goal_plans_guard" function: who may move a plan where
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
CREATE TRIGGER "sp_goal_plans_guard" BEFORE INSERT OR UPDATE ON "sp_goal_plans" FOR EACH ROW EXECUTE FUNCTION "sp_goal_plans_guard"();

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
CREATE TRIGGER "sp_goal_plans_log" AFTER INSERT OR UPDATE ON "sp_goal_plans" FOR EACH ROW EXECUTE FUNCTION "sp_goal_plans_log"();

-- create "sp_goals_guard" function: goals of an open plan, on the salesperson's own leads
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
CREATE TRIGGER "sp_goals_guard" BEFORE INSERT OR UPDATE OR DELETE ON "sp_goals" FOR EACH ROW EXECUTE FUNCTION "sp_goals_guard"();

CREATE POLICY "Own goal plans readable" ON "sp_goal_plans" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR is_current_user_admin());
CREATE POLICY "Own goal plans added" ON "sp_goal_plans" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((owner_id = auth.uid()) AND sp_can('use_price_calculator'::text));
CREATE POLICY "Goal plans moved" ON "sp_goal_plans" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((owner_id = auth.uid()) OR is_current_user_admin()) WITH CHECK ((owner_id = auth.uid()) OR is_current_user_admin());
CREATE POLICY "Own goals readable" ON "sp_goals" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR is_current_user_admin());
CREATE POLICY "Own goals written" ON "sp_goals" AS PERMISSIVE FOR ALL TO PUBLIC USING ((owner_id = auth.uid()) AND sp_can('use_price_calculator'::text)) WITH CHECK ((owner_id = auth.uid()) AND sp_can('use_price_calculator'::text));
CREATE POLICY "Own goal plan events readable" ON "sp_goal_plan_events" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR is_current_user_admin());

-- KAN-147: activities toward each goal, challenges raised to the admin, Today list.
-- An activity (call, visit, demo, price list, follow-up, negotiation, order) is on one of the salesperson's
-- leads, optionally tied to that month's goal on the lead, with a due date. It ends done (with an outcome) or
-- cancelled (with a reason); a planned activity past its date is overdue (shown by the app). The due date moves
-- only through sp_reschedule_activity, which needs a reason; every move is kept.
-- A challenge (price, competitor, credit, stock, product, other) is logged on a lead; the salesperson may raise
-- it to the admin, who replies; either marks it resolved.

-- create "sp_activities" table
CREATE TABLE "sp_activities" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "owner_id" uuid NOT NULL DEFAULT auth.uid(),
  "lead_id" uuid NOT NULL,
  "goal_id" uuid NULL,
  "kind" text NOT NULL,
  "title" text NULL,
  "due_on" date NOT NULL,
  "status" text NOT NULL DEFAULT 'planned',
  "outcome" text NULL,
  "closed_at" timestamptz NULL,
  "reschedules" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_activities_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_activities_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "sp_leads" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_activities_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "sp_goals" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_activities_kind_check" CHECK (kind = ANY (ARRAY['call'::text, 'visit'::text, 'demo'::text, 'price_list'::text, 'follow_up'::text, 'negotiation'::text, 'order'::text])),
  CONSTRAINT "sp_activities_status_check" CHECK (status = ANY (ARRAY['planned'::text, 'done'::text, 'cancelled'::text])),
  CONSTRAINT "sp_activities_title_check" CHECK (length(title) <= 120),
  CONSTRAINT "sp_activities_outcome_check" CHECK (((status = 'planned'::text) AND (outcome IS NULL) AND (closed_at IS NULL)) OR ((status <> 'planned'::text) AND (outcome IS NOT NULL) AND (length(btrim(outcome)) >= 1) AND (length(outcome) <= 300) AND (closed_at IS NOT NULL)))
);
CREATE INDEX "sp_activities_owner_id_status_due_on_idx" ON "sp_activities" ("owner_id", "status", "due_on");
CREATE INDEX "sp_activities_lead_id_idx" ON "sp_activities" ("lead_id");
CREATE INDEX "sp_activities_goal_id_idx" ON "sp_activities" ("goal_id");
COMMENT ON TABLE "sp_activities" IS 'A sales activity on a lead, optionally toward that month''s goal: planned, done with an outcome, or cancelled with a reason; the due date moves only with a reason (KAN-147).';
ALTER TABLE "sp_activities" ENABLE ROW LEVEL SECURITY;

-- create "sp_activity_reschedules" table
CREATE TABLE "sp_activity_reschedules" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "activity_id" uuid NOT NULL,
  "owner_id" uuid NOT NULL,
  "old_due_on" date NOT NULL,
  "new_due_on" date NOT NULL,
  "reason" text NOT NULL,
  "changed_by" uuid NULL,
  "changed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_activity_reschedules_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "sp_activities" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_activity_reschedules_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
CREATE INDEX "sp_activity_reschedules_activity_id_idx" ON "sp_activity_reschedules" ("activity_id");
COMMENT ON TABLE "sp_activity_reschedules" IS 'Every move of an activity''s due date with the reason, written by a trigger, add-only (KAN-147).';
ALTER TABLE "sp_activity_reschedules" ENABLE ROW LEVEL SECURITY;

-- create "sp_challenges" table
CREATE TABLE "sp_challenges" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "owner_id" uuid NOT NULL DEFAULT auth.uid(),
  "lead_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "detail" text NOT NULL,
  "raised" boolean NOT NULL DEFAULT false,
  "raised_at" timestamptz NULL,
  "admin_reply" text NULL,
  "replied_by" uuid NULL,
  "replied_at" timestamptz NULL,
  "status" text NOT NULL DEFAULT 'open',
  "resolved_by" uuid NULL,
  "resolved_at" timestamptz NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_challenges_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_challenges_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "sp_leads" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_challenges_replied_by_fkey" FOREIGN KEY ("replied_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_challenges_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_challenges_kind_check" CHECK (kind = ANY (ARRAY['price'::text, 'competitor'::text, 'credit'::text, 'stock'::text, 'product'::text, 'other'::text])),
  CONSTRAINT "sp_challenges_detail_check" CHECK ((length(btrim(detail)) >= 1) AND (length(detail) <= 500)),
  CONSTRAINT "sp_challenges_admin_reply_check" CHECK (length(admin_reply) <= 500),
  CONSTRAINT "sp_challenges_status_check" CHECK (status = ANY (ARRAY['open'::text, 'resolved'::text]))
);
CREATE INDEX "sp_challenges_lead_id_idx" ON "sp_challenges" ("lead_id");
CREATE INDEX "sp_challenges_status_raised_idx" ON "sp_challenges" ("status", "raised");
COMMENT ON TABLE "sp_challenges" IS 'A challenge on a lead (price, competitor, credit, stock, product, other), optionally raised to the admin, who replies; open or resolved (KAN-147).';
ALTER TABLE "sp_challenges" ENABLE ROW LEVEL SECURITY;

-- create "sp_activities_guard" function
CREATE FUNCTION "sp_activities_guard" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_reason text := NULLIF(btrim(current_setting('sp.reschedule_reason', true)), '');
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- a lead deleted with its activities (cascade) is not refused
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
    NEW.reschedules := 0;
    NEW.closed_at := NULL;
    RETURN NEW;
  END IF;
  IF (NEW.owner_id, NEW.lead_id, NEW.created_at) IS DISTINCT FROM (OLD.owner_id, OLD.lead_id, OLD.created_at) THEN
    RAISE EXCEPTION 'The salesperson and lead of an activity cannot be changed.' USING ERRCODE = 'check_violation';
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
CREATE TRIGGER "sp_activities_guard" BEFORE INSERT OR UPDATE OR DELETE ON "sp_activities" FOR EACH ROW EXECUTE FUNCTION "sp_activities_guard"();

-- create "sp_activities_log_reschedule" function
CREATE FUNCTION "sp_activities_log_reschedule" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NEW.due_on IS DISTINCT FROM OLD.due_on THEN
    INSERT INTO sp_activity_reschedules (activity_id, owner_id, old_due_on, new_due_on, reason, changed_by)
    VALUES (NEW.id, NEW.owner_id, OLD.due_on, NEW.due_on, btrim(current_setting('sp.reschedule_reason', true)), auth.uid());
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER "sp_activities_log_reschedule" AFTER UPDATE ON "sp_activities" FOR EACH ROW EXECUTE FUNCTION "sp_activities_log_reschedule"();

-- create "sp_reschedule_activity" function: the only way to move a due date
CREATE FUNCTION "sp_reschedule_activity" ("p_id" uuid, "p_due_on" date, "p_reason" text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_rows integer;
BEGIN
  IF p_reason IS NULL OR length(btrim(p_reason)) < 1 OR length(p_reason) > 300 THEN
    RAISE EXCEPTION 'Give a reason (up to 300 letters) to move the activity.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM set_config('sp.reschedule_reason', btrim(p_reason), true);
  UPDATE sp_activities SET due_on = p_due_on WHERE id = p_id AND status = 'planned';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  PERFORM set_config('sp.reschedule_reason', '', true);
  IF v_rows = 0 THEN
    RAISE EXCEPTION 'No planned activity of yours with that id.' USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;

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
CREATE TRIGGER "sp_challenges_guard" BEFORE INSERT OR UPDATE OR DELETE ON "sp_challenges" FOR EACH ROW EXECUTE FUNCTION "sp_challenges_guard"();

CREATE POLICY "Own sales activities readable" ON "sp_activities" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR is_current_user_admin());
CREATE POLICY "Own sales activities written" ON "sp_activities" AS PERMISSIVE FOR ALL TO PUBLIC USING ((owner_id = auth.uid()) AND sp_can('use_price_calculator'::text)) WITH CHECK ((owner_id = auth.uid()) AND sp_can('use_price_calculator'::text));
CREATE POLICY "Own activity reschedules readable" ON "sp_activity_reschedules" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR is_current_user_admin());
CREATE POLICY "Own challenges readable" ON "sp_challenges" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR is_current_user_admin());
CREATE POLICY "Own challenges added" ON "sp_challenges" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((owner_id = auth.uid()) AND sp_can('use_price_calculator'::text));
CREATE POLICY "Challenges updated" ON "sp_challenges" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (sp_lead_owner_ok(owner_id)) WITH CHECK (sp_lead_owner_ok(owner_id));
CREATE POLICY "Challenges removed" ON "sp_challenges" AS PERMISSIVE FOR DELETE TO PUBLIC USING (sp_lead_owner_ok(owner_id));

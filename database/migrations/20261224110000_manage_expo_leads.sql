-- KAN-227: manage expo leads (Marketing). Owner decisions 24 Dec 2026:
--   * status per lead: new, contacted, interested, not interested (with a reason), converted
--   * a follow-up records how it was done, what happened, the new status and the next follow-up; each one is kept
--     (mk_expo_lead_follow_ups, add-only) and recorded in one step (mk_record_follow_up)
--   * the marketing admin assigns leads to another member, sees follow-ups due per member, and merges two leads
--     with the same mobile (mk_merge_expo_leads)
-- Not interested and converted are closed: no next follow-up.

-- Create "mk_is_member" function: the user may own expo leads (Administrator, or a role with a marketing right)
CREATE FUNCTION "mk_is_member" ("p_user" uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT EXISTS (
  SELECT 1 FROM user_roles ur
  WHERE ur.user_id = p_user
    AND (ur.role = 'admin' OR EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role = ur.role AND rp.resource = 'marketing' AND rp.permission IN ('record_expo_leads', 'admin_marketing')))
);
$$;
-- Modify "mk_expo_leads" table
ALTER TABLE "mk_expo_leads" ADD CONSTRAINT "mk_expo_leads_closed_check" CHECK ((status <> ALL (ARRAY['not_interested'::text, 'converted'::text])) OR (follow_up_on IS NULL)), ADD CONSTRAINT "mk_expo_leads_status_check" CHECK (status = ANY (ARRAY['new'::text, 'contacted'::text, 'interested'::text, 'not_interested'::text, 'converted'::text])), ADD CONSTRAINT "mk_expo_leads_status_reason_check" CHECK (((status <> 'not_interested'::text) OR ((status_reason IS NOT NULL) AND (length(btrim(status_reason)) >= 1))) AND ((status_reason IS NULL) OR (length(status_reason) <= 300))), ADD COLUMN "status" text NOT NULL DEFAULT 'new', ADD COLUMN "status_reason" text NULL, ADD COLUMN "status_changed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()), ADD COLUMN "assigned_by" uuid NULL, ADD COLUMN "assigned_at" timestamptz NULL, ADD CONSTRAINT "mk_expo_leads_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL;
-- Create index "mk_expo_leads_mobile_idx" to table: "mk_expo_leads"
CREATE INDEX "mk_expo_leads_mobile_idx" ON "mk_expo_leads" ("mobile");
-- Set comment to table: "mk_expo_leads"
COMMENT ON TABLE "mk_expo_leads" IS 'Expo leads recorded by the marketing team: expo name, name, mobile (digits, optional +), customer segment (EV owner, EV buyer, architect, contractor/engineer, electrician), next follow-up date + how (both or none), notes; status (new, contacted, interested, not interested with reason, converted; the last two have no next follow-up); brand and selling entity (Genie, Duriyam). A member sees own leads; the marketing admin sees all and may assign them (assigned_by/at) (KAN-226, KAN-227).';
-- Create "mk_expo_lead_follow_ups" table
CREATE TABLE "mk_expo_lead_follow_ups" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "lead_id" uuid NOT NULL,
  "recorded_by" uuid NULL DEFAULT auth.uid(),
  "recorded_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "how" text NULL,
  "outcome" text NOT NULL,
  "status_before" text NOT NULL,
  "status_after" text NOT NULL,
  "next_follow_up_on" date NULL,
  "next_follow_up_how" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "mk_expo_lead_follow_ups_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "mk_expo_leads" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "mk_expo_lead_follow_ups_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mk_expo_lead_follow_ups_how_check" CHECK (how = ANY (ARRAY['call'::text, 'whatsapp'::text, 'visit'::text, 'send_quote'::text])),
  CONSTRAINT "mk_expo_lead_follow_ups_outcome_check" CHECK ((length(btrim(outcome)) >= 1) AND (length(outcome) <= 1000)),
  CONSTRAINT "mk_expo_lead_follow_ups_status_check" CHECK ((status_before = ANY (ARRAY['new'::text, 'contacted'::text, 'interested'::text, 'not_interested'::text, 'converted'::text])) AND (status_after = ANY (ARRAY['new'::text, 'contacted'::text, 'interested'::text, 'not_interested'::text, 'converted'::text]))),
  CONSTRAINT "mk_expo_lead_follow_ups_next_check" CHECK ((next_follow_up_on IS NULL) = (next_follow_up_how IS NULL)),
  CONSTRAINT "mk_expo_lead_follow_ups_next_how_check" CHECK (next_follow_up_how = ANY (ARRAY['call'::text, 'whatsapp'::text, 'visit'::text, 'send_quote'::text]))
);
-- Create index "mk_expo_lead_follow_ups_lead_id_idx" to table: "mk_expo_lead_follow_ups"
CREATE INDEX "mk_expo_lead_follow_ups_lead_id_idx" ON "mk_expo_lead_follow_ups" ("lead_id");
-- Set comment to table: "mk_expo_lead_follow_ups"
COMMENT ON TABLE "mk_expo_lead_follow_ups" IS 'Each follow-up on an expo lead: how it was done (none for a merge note), what happened, status before and after, the next follow-up set. Add-only; visible with the lead (KAN-227).';
-- Enable row-level security for "mk_expo_lead_follow_ups" table
ALTER TABLE "mk_expo_lead_follow_ups" ENABLE ROW LEVEL SECURITY;
-- Modify "mk_expo_leads_stamp" function: assigning (marketing admin, to a member) is recorded; status_changed_at
CREATE OR REPLACE FUNCTION "mk_expo_leads_stamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    IF NOT mk_can('admin_marketing') THEN
      RAISE EXCEPTION 'An expo lead stays with the member who recorded it; only the marketing admin gives it to another member.' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT mk_is_member(NEW.owner_id) THEN
      RAISE EXCEPTION 'An expo lead can only go to a marketing member.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.assigned_by := auth.uid();
    NEW.assigned_at := timezone('utc'::text, now());
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.status_changed_at := timezone('utc'::text, now());
  END IF;
  NEW.created_at := OLD.created_at;
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;
-- Create "mk_record_follow_up" function: one follow-up: kept in the history, and the lead's status and next
-- follow-up set (runs as the caller, so row-level security decides which leads)
CREATE FUNCTION "mk_record_follow_up" ("p_lead" uuid, "p_how" text, "p_outcome" text, "p_status" text, "p_reason" text, "p_next_on" date, "p_next_how" text) RETURNS "mk_expo_leads" LANGUAGE plpgsql SET "search_path" = public AS $$
DECLARE
  l mk_expo_leads;
BEGIN
  SELECT * INTO l FROM mk_expo_leads WHERE id = p_lead FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This lead is not yours, or it was removed.' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO mk_expo_lead_follow_ups (lead_id, how, outcome, status_before, status_after, next_follow_up_on, next_follow_up_how)
  VALUES (p_lead, p_how, btrim(p_outcome), l.status, p_status, p_next_on, p_next_how);
  UPDATE mk_expo_leads
     SET status = p_status,
         status_reason = CASE WHEN p_status = 'not_interested' THEN NULLIF(btrim(p_reason), '') END,
         follow_up_on = p_next_on,
         follow_up_how = p_next_how
   WHERE id = p_lead
  RETURNING * INTO l;
  RETURN l;
END;
$$;
-- Create "mk_merge_expo_leads" function: the marketing admin keeps one of two leads with the same mobile; the other
-- lead's notes and follow-ups move to it (and its next follow-up when the kept lead has none), then it is removed
CREATE FUNCTION "mk_merge_expo_leads" ("p_keep" uuid, "p_drop" uuid) RETURNS "mk_expo_leads" LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  k mk_expo_leads;
  d mk_expo_leads;
  who text;
BEGIN
  IF NOT mk_can('admin_marketing') THEN
    RAISE EXCEPTION 'Only the marketing admin merges leads.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO k FROM mk_expo_leads WHERE id = p_keep FOR UPDATE;
  SELECT * INTO d FROM mk_expo_leads WHERE id = p_drop FOR UPDATE;
  IF k.id IS NULL OR d.id IS NULL OR k.id = d.id THEN
    RAISE EXCEPTION 'Pick two different leads.' USING ERRCODE = 'check_violation';
  END IF;
  IF k.mobile <> d.mobile THEN
    RAISE EXCEPTION 'Only leads with the same mobile can be merged.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, 'a member') INTO who FROM auth.users u WHERE u.id = d.owner_id;
  UPDATE mk_expo_lead_follow_ups SET lead_id = k.id WHERE lead_id = d.id;
  INSERT INTO mk_expo_lead_follow_ups (lead_id, recorded_by, how, outcome, status_before, status_after, next_follow_up_on, next_follow_up_how)
  VALUES (k.id, auth.uid(), NULL, left(format('Merged with the lead recorded by %s at %s on %s (%s).', who, d.event_name, to_char(d.created_at, 'DD Mon YYYY'), d.name), 1000), k.status, k.status, k.follow_up_on, k.follow_up_how);
  UPDATE mk_expo_leads
     SET notes = NULLIF(left(concat_ws(E'\n', k.notes, CASE WHEN d.notes IS NOT NULL THEN format('From %s''s lead: %s', who, d.notes) END), 1000), ''),
         follow_up_on = CASE WHEN k.follow_up_on IS NULL AND k.status NOT IN ('not_interested', 'converted') THEN d.follow_up_on ELSE k.follow_up_on END,
         follow_up_how = CASE WHEN k.follow_up_on IS NULL AND k.status NOT IN ('not_interested', 'converted') THEN d.follow_up_how ELSE k.follow_up_how END
   WHERE id = k.id
  RETURNING * INTO k;
  DELETE FROM mk_expo_leads WHERE id = d.id;
  RETURN k;
END;
$$;
-- Drop "mk_team_names" function (the result gets a column)
DROP FUNCTION "mk_team_names" ();
-- Create "mk_team_names" function: marketing members and the owners of expo leads, with whether they are a member
-- (leads may be assigned to members only); for anyone with a marketing right
CREATE FUNCTION "mk_team_names" () RETURNS TABLE ("user_id" uuid, "name" text, "is_member" boolean) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.id, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, u.id::text), mk_is_member(u.id)
  FROM auth.users u
 WHERE mk_can('record_expo_leads') AND (mk_is_member(u.id) OR EXISTS (SELECT 1 FROM mk_expo_leads l WHERE l.owner_id = u.id))
 ORDER BY 2;
$$;
-- Create policy "Follow-ups of visible leads"
CREATE POLICY "Follow-ups of visible leads" ON "mk_expo_lead_follow_ups" AS PERMISSIVE FOR SELECT TO PUBLIC USING (EXISTS (SELECT 1 FROM mk_expo_leads l WHERE (l.id = mk_expo_lead_follow_ups.lead_id)));
-- Create policy "Follow-ups added"
CREATE POLICY "Follow-ups added" ON "mk_expo_lead_follow_ups" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((recorded_by = auth.uid()) AND (EXISTS (SELECT 1 FROM mk_expo_leads l WHERE (l.id = mk_expo_lead_follow_ups.lead_id))));

-- Signed-in users only (Atlas does not track GRANT / REVOKE here).
REVOKE ALL ON FUNCTION mk_is_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mk_is_member(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mk_team_names() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mk_team_names() TO authenticated, service_role;
REVOKE ALL ON FUNCTION mk_record_follow_up(uuid, text, text, text, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mk_record_follow_up(uuid, text, text, text, text, date, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mk_merge_expo_leads(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mk_merge_expo_leads(uuid, uuid) TO authenticated, service_role;

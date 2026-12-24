-- KAN-228: hand over interested expo leads to Sales. Owner decisions 24 Dec 2026:
--   * only the marketing admin hands over, picking the salesperson; the sales admin may reassign later
--   * the location Sales needs is asked at hand-over (optional map link)
--   * a Sales lead is made (or the salesperson's lead with the same phone is used) with a note from the expo
--     (segment, notes, marketing follow-ups) and a planned call for today
--   * the expo lead becomes Converted, linked to the Sales lead and read-only; marketing sees the Sales stage

-- Modify "sp_leads" table
ALTER TABLE "sp_leads" ADD CONSTRAINT "sp_leads_source_check" CHECK (source = 'expo'::text), ADD CONSTRAINT "sp_leads_source_note_check" CHECK (length(source_note) <= 2000), ADD COLUMN "source" text NULL, ADD COLUMN "source_note" text NULL;
-- Set comment to table: "sp_leads"
COMMENT ON TABLE "sp_leads" IS 'A salesperson''s leads: name, optional company, phone (digits, optional +), location (required), optional map location (latitude/longitude, map link); type (end customer or dealer), stage (lead, prospect, negotiation, customer, lost with reason), expected close month (first day); source (expo) and a note from Marketing when handed over. Only the owner and the admin can see a lead; the admin may assign it to another salesperson (assigned_by/at) (KAN-141, KAN-142, KAN-144, KAN-228).';
-- Modify "mk_expo_leads" table
ALTER TABLE "mk_expo_leads" ADD CONSTRAINT "mk_expo_leads_handed_check" CHECK ((handed_over_at IS NOT NULL) OR ((sales_lead_id IS NULL) AND (handed_over_to IS NULL) AND (handed_over_by IS NULL))), ADD COLUMN "sales_lead_id" uuid NULL, ADD COLUMN "handed_over_to" uuid NULL, ADD COLUMN "handed_over_by" uuid NULL, ADD COLUMN "handed_over_at" timestamptz NULL, ADD CONSTRAINT "mk_expo_leads_sales_lead_id_fkey" FOREIGN KEY ("sales_lead_id") REFERENCES "sp_leads" ("id") ON UPDATE NO ACTION ON DELETE SET NULL, ADD CONSTRAINT "mk_expo_leads_handed_over_to_fkey" FOREIGN KEY ("handed_over_to") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL, ADD CONSTRAINT "mk_expo_leads_handed_over_by_fkey" FOREIGN KEY ("handed_over_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL;
-- Create index "mk_expo_leads_sales_lead_id_idx" to table: "mk_expo_leads"
CREATE INDEX "mk_expo_leads_sales_lead_id_idx" ON "mk_expo_leads" ("sales_lead_id");
-- Modify "mk_expo_leads_stamp" function: a lead handed to Sales stays as it was
CREATE OR REPLACE FUNCTION "mk_expo_leads_stamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- KAN-228: a lead handed to Sales stays as it was (only the link is cleared when Sales removes its lead)
  IF OLD.handed_over_at IS NOT NULL AND (to_jsonb(NEW) - 'sales_lead_id' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'sales_lead_id' - 'updated_at') THEN
    RAISE EXCEPTION 'This lead was handed to Sales and cannot be changed.' USING ERRCODE = 'check_violation';
  END IF;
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
-- Create "mk_expo_leads_keep_handed" function: a lead handed to Sales is not removed
CREATE FUNCTION "mk_expo_leads_keep_handed" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.handed_over_at IS NOT NULL THEN
    RAISE EXCEPTION 'This lead was handed to Sales and cannot be removed.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END;
$$;
-- Create trigger "mk_expo_leads_keep_handed"
CREATE TRIGGER "mk_expo_leads_keep_handed" BEFORE DELETE ON "mk_expo_leads" FOR EACH ROW EXECUTE FUNCTION "mk_expo_leads_keep_handed"();
-- Modify "mk_record_follow_up" function: no follow-up on a lead handed to Sales
CREATE OR REPLACE FUNCTION "mk_record_follow_up" ("p_lead" uuid, "p_how" text, "p_outcome" text, "p_status" text, "p_reason" text, "p_next_on" date, "p_next_how" text) RETURNS "mk_expo_leads" LANGUAGE plpgsql SET "search_path" = public AS $$
DECLARE
  l mk_expo_leads;
BEGIN
  SELECT * INTO l FROM mk_expo_leads WHERE id = p_lead FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This lead is not yours, or it was removed.' USING ERRCODE = 'check_violation';
  END IF;
  IF l.handed_over_at IS NOT NULL THEN
    RAISE EXCEPTION 'This lead was handed to Sales: the salesperson follows it up now.' USING ERRCODE = 'check_violation';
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
-- Modify "mk_merge_expo_leads" function: a lead handed to Sales is not merged
CREATE OR REPLACE FUNCTION "mk_merge_expo_leads" ("p_keep" uuid, "p_drop" uuid) RETURNS "mk_expo_leads" LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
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
  IF k.handed_over_at IS NOT NULL OR d.handed_over_at IS NOT NULL THEN
    RAISE EXCEPTION 'A lead handed to Sales cannot be merged.' USING ERRCODE = 'check_violation';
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
-- Create "mk_hand_over_to_sales" function: the marketing admin hands an interested lead to a salesperson
CREATE FUNCTION "mk_hand_over_to_sales" ("p_lead" uuid, "p_salesperson" uuid, "p_location" text, "p_map_link" text) RETURNS "mk_expo_leads" LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  l mk_expo_leads;
  sid uuid;
  who text;
  seller text;
  note text;
  history text;
  loc text := NULLIF(btrim(p_location), '');
  map text := NULLIF(btrim(p_map_link), '');
  today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF NOT mk_can('admin_marketing') THEN
    RAISE EXCEPTION 'Only the marketing admin hands leads to Sales.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO l FROM mk_expo_leads WHERE id = p_lead FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This lead was removed.' USING ERRCODE = 'check_violation';
  END IF;
  IF l.handed_over_at IS NOT NULL THEN
    RAISE EXCEPTION 'This lead was already handed to Sales.' USING ERRCODE = 'check_violation';
  END IF;
  IF l.status <> 'interested' THEN
    RAISE EXCEPTION 'Only an interested lead is handed to Sales.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_salesperson IS NULL OR NOT sp_is_salesperson(p_salesperson) THEN
    RAISE EXCEPTION 'Pick a salesperson (Sales role).' USING ERRCODE = 'check_violation';
  END IF;
  IF loc IS NULL OR length(loc) > 200 THEN
    RAISE EXCEPTION 'Type the location (area or town, up to 200 letters).' USING ERRCODE = 'check_violation';
  END IF;
  IF map IS NOT NULL AND (map !~ '^https?://' OR length(map) > 500) THEN
    RAISE EXCEPTION 'The map link must start with http:// or https://.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, 'a member') INTO who FROM auth.users u WHERE u.id = l.owner_id;
  SELECT COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, 'the salesperson') INTO seller FROM auth.users u WHERE u.id = p_salesperson;
  SELECT string_agg(format('- %s %s: %s', to_char(f.recorded_at AT TIME ZONE 'Asia/Kolkata', 'DD Mon'), COALESCE(replace(f.how, '_', ' '), 'note'), f.outcome), E'\n' ORDER BY f.recorded_at)
    INTO history FROM mk_expo_lead_follow_ups f WHERE f.lead_id = l.id;
  note := left(concat_ws(E'\n',
    format('From the expo: %s, recorded by %s on %s. Segment: %s.', l.event_name, who, to_char(l.created_at AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY'),
      CASE l.segment WHEN 'ev_owner' THEN 'EV owner' WHEN 'ev_buyer' THEN 'EV buyer' WHEN 'contractor_engineer' THEN 'Contractor / engineer' ELSE initcap(l.segment) END),
    CASE WHEN l.notes IS NOT NULL THEN 'Notes: ' || l.notes END,
    CASE WHEN history IS NOT NULL THEN E'Marketing follow-ups:\n' || history END), 2000);
  SELECT id INTO sid FROM sp_leads WHERE owner_id = p_salesperson AND phone = l.mobile;
  IF sid IS NULL THEN
    INSERT INTO sp_leads (owner_id, name, phone, location, map_link, assigned_by, assigned_at, source, source_note)
    VALUES (p_salesperson, l.name, l.mobile, loc, map, auth.uid(), timezone('utc'::text, now()), 'expo', note)
    RETURNING id INTO sid;
  ELSE
    UPDATE sp_leads SET source = COALESCE(source, 'expo'), source_note = left(concat_ws(E'\n\n', source_note, note), 2000) WHERE id = sid;
  END IF;
  INSERT INTO sp_activities (owner_id, lead_id, kind, title, due_on)
  VALUES (p_salesperson, sid, 'call', 'Call: interested lead from the expo (Marketing)', today);
  INSERT INTO mk_expo_lead_follow_ups (lead_id, recorded_by, how, outcome, status_before, status_after)
  VALUES (l.id, auth.uid(), NULL, left(format('Handed to Sales: %s (%s).', seller, loc), 1000), l.status, 'converted');
  UPDATE mk_expo_leads
     SET status = 'converted', status_reason = NULL, follow_up_on = NULL, follow_up_how = NULL,
         sales_lead_id = sid, handed_over_to = p_salesperson, handed_over_by = auth.uid(), handed_over_at = timezone('utc'::text, now())
   WHERE id = l.id
  RETURNING * INTO l;
  RETURN l;
END;
$$;
-- Create "mk_sales_progress" function: the Sales stage of the handed-over leads the caller can see
CREATE FUNCTION "mk_sales_progress" () RETURNS TABLE ("expo_lead_id" uuid, "salesperson" text, "stage" text, "stage_changed_at" timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT e.id, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, 'Salesperson'), s.stage, s.stage_changed_at
  FROM mk_expo_leads e
  JOIN sp_leads s ON s.id = e.sales_lead_id
  LEFT JOIN auth.users u ON u.id = s.owner_id
 WHERE mk_expo_lead_ok(e.owner_id);
$$;
-- Create "mk_salespeople" function: the salespeople the marketing admin can hand leads to
CREATE FUNCTION "mk_salespeople" () RETURNS TABLE ("user_id" uuid, "name" text) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.id, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, u.id::text)
  FROM auth.users u
 WHERE mk_can('admin_marketing') AND sp_is_salesperson(u.id)
 ORDER BY 2;
$$;

-- Signed-in users only (Atlas does not track GRANT / REVOKE here).
REVOKE ALL ON FUNCTION mk_hand_over_to_sales(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mk_hand_over_to_sales(uuid, uuid, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mk_sales_progress() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mk_sales_progress() TO authenticated, service_role;
REVOKE ALL ON FUNCTION mk_salespeople() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mk_salespeople() TO authenticated, service_role;

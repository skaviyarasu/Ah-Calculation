-- atlas:import mk_can.sql
-- atlas:import sp_is_salesperson.sql
-- atlas:import ../tables/mk_expo_leads.sql
-- atlas:import ../tables/mk_expo_lead_follow_ups.sql
-- atlas:import ../tables/sp_leads.sql
-- atlas:import ../tables/sp_activities.sql

-- create "mk_hand_over_to_sales" function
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

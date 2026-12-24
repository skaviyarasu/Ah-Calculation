-- atlas:import mk_can.sql
-- atlas:import ../tables/mk_expo_leads.sql
-- atlas:import ../tables/mk_expo_lead_follow_ups.sql

-- create "mk_merge_expo_leads" function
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

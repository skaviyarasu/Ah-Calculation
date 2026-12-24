-- atlas:import ../tables/mk_expo_leads.sql
-- atlas:import ../tables/mk_expo_lead_follow_ups.sql

-- create "mk_record_follow_up" function
CREATE FUNCTION "mk_record_follow_up" ("p_lead" uuid, "p_how" text, "p_outcome" text, "p_status" text, "p_reason" text, "p_next_on" date, "p_next_how" text) RETURNS "mk_expo_leads" LANGUAGE plpgsql SET "search_path" = public AS $$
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

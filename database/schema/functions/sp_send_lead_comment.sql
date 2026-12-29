-- atlas:import sp_is_sales_admin.sql
-- atlas:import sp_activities_guard.sql
-- atlas:import ../tables/sp_activities.sql
-- atlas:import ../tables/sp_leads.sql

-- create "sp_send_lead_comment" function
CREATE FUNCTION "sp_send_lead_comment" ("p_lead_id" uuid, "p_comment" text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_owner uuid;
  v_id uuid;
BEGIN
  IF NOT sp_is_sales_admin() THEN
    RAISE EXCEPTION 'Only the sales admin sends a comment on a lead.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_comment IS NULL OR length(btrim(p_comment)) < 1 OR length(btrim(p_comment)) > 500 THEN
    RAISE EXCEPTION 'Type the comment (up to 500 letters).' USING ERRCODE = 'check_violation';
  END IF;
  SELECT owner_id INTO v_owner FROM sp_leads WHERE id = p_lead_id;
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'No lead with that id.' USING ERRCODE = 'no_data_found';
  END IF;
  PERFORM set_config('sp.sending_comment', 'on', true);
  INSERT INTO sp_activities (owner_id, lead_id, kind, due_on, sent_by, comment)
  VALUES (v_owner, p_lead_id, 'admin_comment', (now() AT TIME ZONE 'Asia/Kolkata')::date, auth.uid(), btrim(p_comment))
  RETURNING id INTO v_id;
  PERFORM set_config('sp.sending_comment', 'off', true);
  RETURN v_id;
END;
$$;
-- set comment to function: "sp_send_lead_comment"
COMMENT ON FUNCTION "sp_send_lead_comment" IS 'KAN-262: the sales admin comments on a lead; it becomes an activity of the lead''s salesperson due today (India date), closed only by their reply. Returns the activity id.';

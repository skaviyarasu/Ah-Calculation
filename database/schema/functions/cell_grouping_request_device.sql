-- atlas:import cell_grouping_key_hash.sql
-- atlas:import current_user_has_any_permission.sql
-- atlas:import cell_grouping_is_admin.sql
-- atlas:import ../tables/cell_grouping_devices.sql

-- create "cell_grouping_request_device" function
CREATE FUNCTION "cell_grouping_request_device" ("p_device_key" text, "p_name" text, "p_user_agent" text DEFAULT NULL::text) RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  h TEXT := cell_grouping_key_hash(p_device_key);
  existing cell_grouping_devices;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first.'; END IF;
  IF NOT (cell_grouping_is_admin()
          OR current_user_has_any_permission('process_grading_reports', 'cell_grouping')
          OR current_user_has_any_permission('manage_grouping_rules', 'cell_grouping')) THEN
    RAISE EXCEPTION 'You do not have access to Group cells.';
  END IF;
  IF h IS NULL THEN RAISE EXCEPTION 'Invalid device key.'; END IF;
  IF length(trim(COALESCE(p_name, ''))) = 0 THEN RAISE EXCEPTION 'Give the device a name.'; END IF;

  SELECT * INTO existing FROM cell_grouping_devices WHERE key_hash = h;
  IF FOUND THEN
    -- a revoked/rejected key is never reused: the app makes a new key and asks again
    RETURN json_build_object('status', existing.status);
  END IF;

  INSERT INTO cell_grouping_devices (key_hash, name, user_agent, requested_by, requested_by_email)
  VALUES (h, left(trim(p_name), 120), left(p_user_agent, 300), auth.uid(), (SELECT email FROM auth.users WHERE id = auth.uid()));
  RETURN json_build_object('status', 'pending');
END;
$$;

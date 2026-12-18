-- atlas:import cell_grouping_device_approval_on.sql
-- atlas:import cell_grouping_key_hash.sql
-- atlas:import cell_grouping_request_from_office.sql
-- atlas:import current_user_has_any_permission.sql
-- atlas:import cell_grouping_is_admin.sql
-- atlas:import ../tables/cell_grouping_devices.sql

-- create "cell_grouping_access_problem" function
CREATE FUNCTION "cell_grouping_access_problem" ("p_device_key" text) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN 'NOT_SIGNED_IN';
  END IF;
  IF cell_grouping_is_admin() THEN
    RETURN NULL;
  END IF;
  IF NOT (current_user_has_any_permission('process_grading_reports', 'cell_grouping')
          OR current_user_has_any_permission('manage_grouping_rules', 'cell_grouping')) THEN
    RETURN 'NO_PERMISSION';
  END IF;
  IF NOT cell_grouping_request_from_office() THEN
    RETURN 'OFFICE_ONLY';
  END IF;
  IF cell_grouping_device_approval_on() AND NOT EXISTS (
    SELECT 1 FROM cell_grouping_devices WHERE key_hash = cell_grouping_key_hash(p_device_key) AND status = 'active'
  ) THEN
    RETURN 'DEVICE_NOT_APPROVED';
  END IF;
  RETURN NULL;
END;
$$;

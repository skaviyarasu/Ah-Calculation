-- atlas:import cell_grouping_access_problem.sql
-- atlas:import cell_grouping_run_needs_rerun.sql
-- atlas:import ../tables/cell_grouping_runs.sql

-- create "cell_grouping_rerun_candidates" function
CREATE FUNCTION "cell_grouping_rerun_candidates" ("p_device_key" text) RETURNS SETOF json LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  problem TEXT := cell_grouping_access_problem(p_device_key);
BEGIN
  IF problem IS NOT NULL THEN
    RAISE EXCEPTION '%', problem USING HINT = 'cell_grouping_access';
  END IF;
  RETURN QUERY
    SELECT json_build_object(
      'id', r.id, 'created_at', r.created_at, 'user_email', r.user_email, 'chemistry', r.chemistry,
      'rules_id', r.rules_id, 'rules_file_name', r.rules_file_name, 'input_kind', r.input_kind,
      'input_file_name', r.input_file_name, 'input_file_count', r.input_file_count,
      'input_file_names', r.input_file_names, 'cells_read', r.cells_read, 'cells_removed', r.cells_removed,
      'cells_not_converted', r.cells_not_converted, 'cells_grouped', r.cells_grouped,
      'group_counts', r.group_counts, 'unassigned_count', r.unassigned_count, 'rejected_count', r.rejected_count,
      'report_path', r.report_path, 'rerun_of', r.rerun_of
    )
    FROM cell_grouping_runs r
    WHERE cell_grouping_run_needs_rerun(r)
    ORDER BY r.created_at DESC
    LIMIT 500;
END;
$$;

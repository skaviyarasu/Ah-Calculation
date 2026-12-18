-- atlas:import cell_grouping_run_needs_rerun.sql
-- atlas:import current_user_has_any_permission.sql
-- atlas:import cell_grouping_is_admin.sql
-- atlas:import ../tables/cell_grouping_runs.sql

-- create "cell_grouping_rerun_read_allowed" function
CREATE FUNCTION "cell_grouping_rerun_read_allowed" ("p_object_name" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT (cell_grouping_is_admin() OR current_user_has_any_permission('process_grading_reports', 'cell_grouping'))
     AND EXISTS (
       SELECT 1 FROM cell_grouping_runs r
       WHERE r.id::text = split_part(p_object_name, '/', 3)     -- path: yyyy/mm/<run id>/<kind>/<file>
         AND r.report_path = p_object_name
         AND cell_grouping_run_needs_rerun(r)
     );
$$;

-- atlas:import cell_grouping_latest_rules_id.sql
-- atlas:import ../tables/cell_grouping_runs.sql

-- create "cell_grouping_run_needs_rerun" function
CREATE FUNCTION "cell_grouping_run_needs_rerun" ("r" "cell_grouping_runs") RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT r.unassigned_count > 0
     AND r.report_path IS NOT NULL
     AND cell_grouping_latest_rules_id(r.chemistry) IS NOT NULL
     AND r.rules_id IS DISTINCT FROM cell_grouping_latest_rules_id(r.chemistry)
     AND NOT EXISTS (SELECT 1 FROM cell_grouping_runs c WHERE c.rerun_of = r.id);
$$;

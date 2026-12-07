-- atlas:import ../tables/cell_grouping_runs.sql

-- create "cell_grouping_run_upload_allowed" function
CREATE FUNCTION "cell_grouping_run_upload_allowed" ("p_object_name" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT EXISTS (
    SELECT 1 FROM cell_grouping_runs r
    WHERE r.id::text = split_part(p_object_name, '/', 3)       -- path: yyyy/mm/<run id>/<kind>/<file>
      AND r.user_id = auth.uid()
      AND r.created_at > TIMEZONE('utc'::text, NOW()) - INTERVAL '1 hour'
      AND p_object_name IN (r.input_path, r.report_path, r.raw_input_path)
  );
$$;

-- atlas:import cell_grouping_access_problem.sql
-- atlas:import cell_grouping_latest_rules_id.sql
-- atlas:import cell_grouping_run_needs_rerun.sql
-- atlas:import ../tables/cell_grouping_runs.sql

-- create "cell_grouping_record_run" function
CREATE FUNCTION "cell_grouping_record_run" ("p_device_key" text, "p_run" jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  problem TEXT := cell_grouping_access_problem(p_device_key);
  run_id UUID := (p_run ->> 'id')::uuid;
  original_id UUID := NULLIF(p_run ->> 'rerun_of', '')::uuid;
  original cell_grouping_runs;
  v_input_path TEXT := p_run ->> 'input_path';
  v_raw_path TEXT := NULLIF(p_run ->> 'raw_input_path', '');
BEGIN
  IF problem IS NOT NULL THEN
    RAISE EXCEPTION '%', problem USING HINT = 'cell_grouping_access';
  END IF;
  IF original_id IS NOT NULL THEN
    SELECT * INTO original FROM cell_grouping_runs WHERE id = original_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The run to rerun was not found.';
    END IF;
    IF NOT cell_grouping_run_needs_rerun(original) THEN
      RAISE EXCEPTION 'This run was already rerun, has no NA cells, or already uses the newest rules.';
    END IF;
    IF original.chemistry IS DISTINCT FROM p_run ->> 'chemistry'
       OR NULLIF(p_run ->> 'rules_id', '')::uuid IS DISTINCT FROM cell_grouping_latest_rules_id(original.chemistry) THEN
      RAISE EXCEPTION 'A rerun must use the newest published % rules. Reload the page and try again.', original.chemistry;
    END IF;
    -- a rerun keeps the original's input; only its report is new
    v_input_path := original.input_path;
    v_raw_path := original.raw_input_path;
  END IF;
  INSERT INTO cell_grouping_runs (
    id, user_id, user_email, chemistry, rules_id, rules_file_name, input_kind, input_file_name, input_file_count,
    input_file_names, cells_read, cells_removed, cells_not_converted, cells_grouped, group_counts,
    unassigned_count, rejected_count, input_path, report_path, raw_input_path, rerun_of
  ) VALUES (
    run_id, auth.uid(), (SELECT email FROM auth.users WHERE id = auth.uid()),
    p_run ->> 'chemistry', NULLIF(p_run ->> 'rules_id', '')::uuid, p_run ->> 'rules_file_name', p_run ->> 'input_kind',
    p_run ->> 'input_file_name', COALESCE((p_run ->> 'input_file_count')::int, 1),
    CASE WHEN jsonb_typeof(p_run -> 'input_file_names') = 'array'
         THEN ARRAY(SELECT jsonb_array_elements_text(p_run -> 'input_file_names')) END,
    (p_run ->> 'cells_read')::int, COALESCE((p_run ->> 'cells_removed')::int, 0), COALESCE((p_run ->> 'cells_not_converted')::int, 0),
    (p_run ->> 'cells_grouped')::int, COALESCE(p_run -> 'group_counts', '{}'::jsonb),
    COALESCE((p_run ->> 'unassigned_count')::int, 0), COALESCE((p_run ->> 'rejected_count')::int, 0),
    v_input_path, p_run ->> 'report_path', v_raw_path, original_id
  );
  RETURN run_id;
END;
$$;

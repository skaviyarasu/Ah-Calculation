-- atlas:import cell_grouping_access_problem.sql
-- atlas:import ../tables/cell_grouping_rules.sql

-- create "cell_grouping_published_rules" function
CREATE FUNCTION "cell_grouping_published_rules" ("p_device_key" text) RETURNS TABLE ("id" uuid, "chemistry" text, "file_name" text, "yaml_text" text, "uploaded_by_email" text, "uploaded_at" timestamptz) LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  problem TEXT := cell_grouping_access_problem(p_device_key);
BEGIN
  IF problem IS NOT NULL THEN
    RAISE EXCEPTION '%', problem USING HINT = 'cell_grouping_access';
  END IF;
  RETURN QUERY
    SELECT DISTINCT ON (r.chemistry) r.id, r.chemistry, r.file_name, r.yaml_text, r.uploaded_by_email, r.uploaded_at
    FROM cell_grouping_rules r
    ORDER BY r.chemistry, r.uploaded_at DESC;
END;
$$;

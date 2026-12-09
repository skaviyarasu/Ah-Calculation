-- atlas:import cell_grouping_access_problem.sql
-- atlas:import cell_grouping_device_approval_on.sql
-- atlas:import cell_grouping_key_hash.sql
-- atlas:import ../tables/cell_grouping_devices.sql

-- create "cell_grouping_device_status" function
CREATE FUNCTION "cell_grouping_device_status" ("p_device_key" text) RETURNS json LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT json_build_object(
    'approval_on', cell_grouping_device_approval_on(),
    'status', COALESCE(d.status, 'unknown'),
    'name', d.name,
    'problem', cell_grouping_access_problem(p_device_key)
  )
  FROM (SELECT 1) AS one
  LEFT JOIN cell_grouping_devices d ON d.key_hash = cell_grouping_key_hash(p_device_key);
$$;

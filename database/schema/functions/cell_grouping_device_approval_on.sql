-- atlas:import ../tables/cell_grouping_devices.sql

-- create "cell_grouping_device_approval_on" function
CREATE FUNCTION "cell_grouping_device_approval_on" () RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT EXISTS (SELECT 1 FROM cell_grouping_devices WHERE status = 'active'); $$;

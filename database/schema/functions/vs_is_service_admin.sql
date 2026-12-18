-- atlas:import vehicle_service_can.sql

-- create "vs_is_service_admin" function
CREATE FUNCTION "vs_is_service_admin" () RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT vehicle_service_can('admin_service'); $$;
-- set comment to function: "vs_is_service_admin"
COMMENT ON FUNCTION "vs_is_service_admin" IS 'KAN-167: Administrator, or a role with admin_service (vehicle_service): reopen, move back a phase, close without delivery.';

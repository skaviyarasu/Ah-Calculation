-- atlas:import ../tables/vs_technicians.sql

-- create "vs_my_technician_id" function
CREATE FUNCTION "vs_my_technician_id" () RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT id FROM vs_technicians WHERE user_id = auth.uid() AND active $$;
-- set comment to function: "vs_my_technician_id"
COMMENT ON FUNCTION "vs_my_technician_id" IS 'The active technician linked to the signed-in login, or null (KAN-106).';

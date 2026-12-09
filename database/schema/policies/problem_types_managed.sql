-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_problem_types.sql

-- create policy "Problem types managed"
CREATE POLICY "Problem types managed" ON "vs_problem_types" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));

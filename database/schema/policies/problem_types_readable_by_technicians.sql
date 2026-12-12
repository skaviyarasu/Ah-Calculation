-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_problem_types.sql

-- create policy "Problem types readable by technicians"
CREATE POLICY "Problem types readable by technicians" ON "vs_problem_types" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text));

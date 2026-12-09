-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_problem_types.sql

-- create policy "Problem types readable"
CREATE POLICY "Problem types readable" ON "vs_problem_types" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

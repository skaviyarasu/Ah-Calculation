-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_problem_type_spares.sql

-- create policy "Problem type spares readable"
CREATE POLICY "Problem type spares readable" ON "vs_problem_type_spares" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

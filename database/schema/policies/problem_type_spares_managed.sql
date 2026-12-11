-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_problem_type_spares.sql

-- create policy "Problem type spares managed"
CREATE POLICY "Problem type spares managed" ON "vs_problem_type_spares" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));

-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_phase_limits.sql

-- create policy "Phase limits readable"
CREATE POLICY "Phase limits readable" ON "vs_phase_limits" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

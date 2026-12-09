-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_units.sql

-- create policy "Units readable"
CREATE POLICY "Units readable" ON "vs_units" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

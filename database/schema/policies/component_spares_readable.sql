-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_component_spares.sql

-- create policy "Component spares readable"
CREATE POLICY "Component spares readable" ON "vs_component_spares" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text) OR vehicle_service_can('record_own_work'::text));

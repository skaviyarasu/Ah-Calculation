-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_component_spares.sql

-- create policy "Component spares managed"
CREATE POLICY "Component spares managed" ON "vs_component_spares" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));

-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_checklist_items.sql

-- create policy "Checklist items managed"
CREATE POLICY "Checklist items managed" ON "vs_checklist_items" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));

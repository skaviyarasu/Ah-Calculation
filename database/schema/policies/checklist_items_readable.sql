-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_checklist_items.sql

-- create policy "Checklist items readable"
CREATE POLICY "Checklist items readable" ON "vs_checklist_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

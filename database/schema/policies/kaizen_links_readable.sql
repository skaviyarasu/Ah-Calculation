-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_kaizen_links.sql

-- create policy "Kaizen links readable"
CREATE POLICY "Kaizen links readable" ON "vs_kaizen_links" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

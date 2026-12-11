-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_vendors.sql

-- create policy "Vendors readable"
CREATE POLICY "Vendors readable" ON "vs_vendors" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

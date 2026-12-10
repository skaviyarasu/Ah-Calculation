-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_kaizens.sql

-- create policy "Kaizens readable"
CREATE POLICY "Kaizens readable" ON "vs_kaizens" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_waits.sql

-- create policy "Waits readable"
CREATE POLICY "Waits readable" ON "vs_job_card_waits" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

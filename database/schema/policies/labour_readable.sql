-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_labour.sql

-- create policy "Labour readable"
CREATE POLICY "Labour readable" ON "vs_job_card_labour" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

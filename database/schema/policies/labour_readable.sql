-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/job_card_labour.sql
-- atlas:import ../tables/job_cards.sql

-- create policy "Labour readable"
CREATE POLICY "Labour readable" ON "job_card_labour" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

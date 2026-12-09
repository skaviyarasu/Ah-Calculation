-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/job_card_delivery_revisions.sql
-- atlas:import ../tables/job_cards.sql

-- create policy "Delivery revisions readable"
CREATE POLICY "Delivery revisions readable" ON "job_card_delivery_revisions" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

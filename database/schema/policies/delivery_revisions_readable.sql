-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_delivery_revisions.sql

-- create policy "Delivery revisions readable"
CREATE POLICY "Delivery revisions readable" ON "vs_job_card_delivery_revisions" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

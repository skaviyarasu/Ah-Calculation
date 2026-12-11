-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_quality_check_items.sql

-- create policy "Quality check items readable"
CREATE POLICY "Quality check items readable" ON "vs_job_card_quality_check_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

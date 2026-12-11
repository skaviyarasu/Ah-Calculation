-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_quotations.sql

-- create policy "Quotations readable"
CREATE POLICY "Quotations readable" ON "vs_job_card_quotations" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

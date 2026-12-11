-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_quote_lines.sql

-- create policy "Quote lines readable"
CREATE POLICY "Quote lines readable" ON "vs_job_card_quote_lines" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

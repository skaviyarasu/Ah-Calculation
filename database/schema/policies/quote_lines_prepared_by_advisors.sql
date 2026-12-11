-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../functions/vs_job_card_quotable.sql
-- atlas:import ../tables/vs_job_card_quote_lines.sql

-- create policy "Quote lines prepared by advisors"
CREATE POLICY "Quote lines prepared by advisors" ON "vs_job_card_quote_lines" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text) AND vs_job_card_quotable(job_card_id)) WITH CHECK (vehicle_service_can('manage_job_cards'::text) AND vs_job_card_quotable(job_card_id));

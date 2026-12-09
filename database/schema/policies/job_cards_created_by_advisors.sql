-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create policy "Job cards created by advisors"
CREATE POLICY "Job cards created by advisors" ON "vs_job_cards" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (vehicle_service_can('manage_job_cards'::text) AND (created_by = auth.uid()));

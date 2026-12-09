-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create policy "Open job cards edited by advisors"
CREATE POLICY "Open job cards edited by advisors" ON "vs_job_cards" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text) AND (status = 'open'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text) AND (status = 'open'::text));

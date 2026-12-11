-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_handovers.sql

-- create policy "Handovers readable"
CREATE POLICY "Handovers readable" ON "vs_job_card_handovers" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

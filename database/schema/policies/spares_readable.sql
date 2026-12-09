-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_spares.sql

-- create policy "Spares readable"
CREATE POLICY "Spares readable" ON "vs_job_card_spares" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

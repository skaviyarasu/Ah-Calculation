-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/job_card_spares.sql
-- atlas:import ../tables/job_cards.sql

-- create policy "Spares readable"
CREATE POLICY "Spares readable" ON "job_card_spares" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

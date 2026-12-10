-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_kaizens.sql

-- create policy "Kaizens managed"
CREATE POLICY "Kaizens managed" ON "vs_kaizens" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text) OR vehicle_service_can('record_job_charges'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text) OR vehicle_service_can('record_job_charges'::text));

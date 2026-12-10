-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_kaizen_countermeasures.sql

-- create policy "Kaizen countermeasures managed"
CREATE POLICY "Kaizen countermeasures managed" ON "vs_kaizen_countermeasures" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text) OR vehicle_service_can('record_job_charges'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text) OR vehicle_service_can('record_job_charges'::text));

-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../functions/vs_job_card_chargeable.sql
-- atlas:import ../tables/vs_job_card_labour.sql

-- create policy "Labour recorded during work"
CREATE POLICY "Labour recorded during work" ON "vs_job_card_labour" AS PERMISSIVE FOR ALL TO PUBLIC USING ((vehicle_service_can('manage_job_cards'::text) OR vehicle_service_can('record_job_charges'::text)) AND vs_job_card_chargeable(job_card_id)) WITH CHECK ((vehicle_service_can('manage_job_cards'::text) OR vehicle_service_can('record_job_charges'::text)) AND vs_job_card_chargeable(job_card_id));

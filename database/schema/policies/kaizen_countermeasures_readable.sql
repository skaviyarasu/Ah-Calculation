-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_kaizen_countermeasures.sql

-- create policy "Kaizen countermeasures readable"
CREATE POLICY "Kaizen countermeasures readable" ON "vs_kaizen_countermeasures" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

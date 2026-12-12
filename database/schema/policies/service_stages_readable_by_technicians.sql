-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_stages.sql

-- create policy "Service stages readable by technicians"
CREATE POLICY "Service stages readable by technicians" ON "vs_stages" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text));

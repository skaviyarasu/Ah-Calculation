-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_service_types.sql

-- create policy "Service types readable by technicians"
CREATE POLICY "Service types readable by technicians" ON "vs_service_types" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text));

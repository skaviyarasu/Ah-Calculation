-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../functions/vs_my_technician_id.sql
-- atlas:import ../tables/vs_technician_service_types.sql

-- create policy "Own technician service types readable"
CREATE POLICY "Own technician service types readable" ON "vs_technician_service_types" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND (technician_id = vs_my_technician_id()));

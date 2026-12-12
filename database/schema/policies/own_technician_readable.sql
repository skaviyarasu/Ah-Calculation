-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_technicians.sql

-- create policy "Own technician readable"
CREATE POLICY "Own technician readable" ON "vs_technicians" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND (user_id = auth.uid()));

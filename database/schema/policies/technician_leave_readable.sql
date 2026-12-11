-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_technician_leave.sql

-- create policy "Technician leave readable"
CREATE POLICY "Technician leave readable" ON "vs_technician_leave" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_technician_leave.sql

-- create policy "Technician leave removed"
CREATE POLICY "Technician leave removed" ON "vs_technician_leave" AS PERMISSIVE FOR DELETE TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text));

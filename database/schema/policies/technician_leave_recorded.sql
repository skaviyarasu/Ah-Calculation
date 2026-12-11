-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_technician_leave.sql

-- create policy "Technician leave recorded"
CREATE POLICY "Technician leave recorded" ON "vs_technician_leave" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (vehicle_service_can('manage_job_cards'::text) AND (set_by = auth.uid()));

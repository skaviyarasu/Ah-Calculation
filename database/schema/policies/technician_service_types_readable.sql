-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_technician_service_types.sql

-- create policy "Technician service types readable"
CREATE POLICY "Technician service types readable" ON "vs_technician_service_types" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

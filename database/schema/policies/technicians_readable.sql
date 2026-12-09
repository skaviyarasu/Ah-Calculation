-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_technicians.sql

-- create policy "Technicians readable"
CREATE POLICY "Technicians readable" ON "vs_technicians" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

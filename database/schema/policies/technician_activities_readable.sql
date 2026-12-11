-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_technician_activities.sql

-- create policy "Technician activities readable"
CREATE POLICY "Technician activities readable" ON "vs_technician_activities" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

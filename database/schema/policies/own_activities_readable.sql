-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../functions/vs_my_technician_id.sql
-- atlas:import ../tables/vs_technician_activities.sql

-- create policy "Own activities readable"
CREATE POLICY "Own activities readable" ON "vs_technician_activities" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND (technician_id = vs_my_technician_id()));

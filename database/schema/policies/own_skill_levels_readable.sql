-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../functions/vs_my_technician_id.sql
-- atlas:import ../tables/vs_skill_levels.sql

-- create policy "Own skill levels readable"
CREATE POLICY "Own skill levels readable" ON "vs_skill_levels" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND (technician_id = vs_my_technician_id()));

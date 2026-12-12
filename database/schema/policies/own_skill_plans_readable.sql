-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../functions/vs_my_technician_id.sql
-- atlas:import ../tables/vs_skill_plans.sql

-- create policy "Own skill plans readable"
CREATE POLICY "Own skill plans readable" ON "vs_skill_plans" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND (technician_id = vs_my_technician_id()));

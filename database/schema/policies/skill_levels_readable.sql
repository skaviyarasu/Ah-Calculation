-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_skill_levels.sql

-- create policy "Skill levels readable"
CREATE POLICY "Skill levels readable" ON "vs_skill_levels" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

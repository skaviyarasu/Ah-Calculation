-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_skill_plans.sql

-- create policy "Skill plans readable"
CREATE POLICY "Skill plans readable" ON "vs_skill_plans" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

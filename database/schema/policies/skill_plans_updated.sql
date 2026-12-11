-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_skill_plans.sql

-- create policy "Skill plans updated by supervisors"
CREATE POLICY "Skill plans updated by supervisors" ON "vs_skill_plans" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text));

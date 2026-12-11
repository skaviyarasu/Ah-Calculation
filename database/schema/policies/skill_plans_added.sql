-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_skill_plans.sql

-- create policy "Skill plans added by supervisors"
CREATE POLICY "Skill plans added by supervisors" ON "vs_skill_plans" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (vehicle_service_can('manage_job_cards'::text));

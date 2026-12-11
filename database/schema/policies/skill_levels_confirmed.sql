-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_skill_levels.sql

-- create policy "Skill levels confirmed by supervisors"
CREATE POLICY "Skill levels confirmed by supervisors" ON "vs_skill_levels" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (vehicle_service_can('manage_job_cards'::text) AND (set_by = auth.uid()));

-- atlas:import ../functions/current_user_has_role.sql
-- atlas:import ../tables/battery_optimization_jobs.sql

-- create policy "Creators can create jobs"
CREATE POLICY "Creators can create jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((auth.uid() = user_id) AND (current_user_has_role('creator'::text) OR current_user_has_role('admin'::text)) AND ((status = 'draft'::text) OR current_user_has_role('admin'::text)));

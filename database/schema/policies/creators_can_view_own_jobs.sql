-- atlas:import ../functions/current_user_has_role.sql
-- atlas:import ../tables/battery_optimization_jobs.sql

-- create policy "Creators can view own jobs"
CREATE POLICY "Creators can view own jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((auth.uid() = user_id) AND (current_user_has_role('creator'::text) OR current_user_has_role('admin'::text)));

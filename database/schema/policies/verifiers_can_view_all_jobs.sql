-- atlas:import ../functions/current_user_has_role.sql
-- atlas:import ../tables/battery_optimization_jobs.sql

-- create policy "Verifiers can view all jobs"
CREATE POLICY "Verifiers can view all jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (current_user_has_role('verifier'::text) OR current_user_has_role('admin'::text) OR ((auth.uid() = user_id) AND current_user_has_role('creator'::text)));

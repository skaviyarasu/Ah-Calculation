-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/battery_optimization_jobs.sql

-- create policy "Admins can view all jobs"
CREATE POLICY "Admins can view all jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (is_current_user_admin());

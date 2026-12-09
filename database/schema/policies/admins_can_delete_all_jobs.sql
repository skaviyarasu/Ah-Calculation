-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/battery_optimization_jobs.sql

-- create policy "Admins can delete all jobs"
CREATE POLICY "Admins can delete all jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR DELETE TO PUBLIC USING (is_current_user_admin());

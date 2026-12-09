-- atlas:import ../tables/battery_optimization_jobs.sql

-- create policy "Users can view own optimization jobs"
CREATE POLICY "Users can view own optimization jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.uid() = user_id);

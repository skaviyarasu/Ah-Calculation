-- atlas:import ../tables/battery_optimization_jobs.sql

-- create policy "Users can update own optimization jobs"
CREATE POLICY "Users can update own optimization jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (auth.uid() = user_id);

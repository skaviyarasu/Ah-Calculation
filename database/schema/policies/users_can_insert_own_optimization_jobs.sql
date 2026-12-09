-- atlas:import ../tables/battery_optimization_jobs.sql

-- create policy "Users can insert own optimization jobs"
CREATE POLICY "Users can insert own optimization jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (auth.uid() = user_id);

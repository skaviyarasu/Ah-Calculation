-- atlas:import ../tables/battery_optimization_jobs.sql

-- create policy "Users can delete own optimization jobs"
CREATE POLICY "Users can delete own optimization jobs" ON "battery_optimization_jobs" AS PERMISSIVE FOR DELETE TO PUBLIC USING (auth.uid() = user_id);

-- atlas:import ../tables/battery_cell_capacities.sql
-- atlas:import ../tables/battery_optimization_jobs.sql

-- create policy "Users can update own cell capacities"
CREATE POLICY "Users can update own cell capacities" ON "battery_cell_capacities" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (EXISTS ( SELECT 1
   FROM battery_optimization_jobs
  WHERE ((battery_optimization_jobs.id = battery_cell_capacities.optimization_job_id) AND (battery_optimization_jobs.user_id = auth.uid()))));

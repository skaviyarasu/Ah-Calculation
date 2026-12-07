-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/cell_grouping_runs.sql

-- create policy "Runs read by admins"
CREATE POLICY "Runs read by admins" ON "cell_grouping_runs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (is_current_user_admin());

-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/sp_targets.sql

-- create policy "Targets managed by admin"
CREATE POLICY "Targets managed by admin" ON "sp_targets" AS PERMISSIVE FOR ALL TO PUBLIC USING (is_current_user_admin()) WITH CHECK (is_current_user_admin());

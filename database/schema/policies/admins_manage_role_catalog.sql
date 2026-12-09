-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/role_catalog.sql

-- create policy "Admins manage role catalog"
CREATE POLICY "Admins manage role catalog" ON "role_catalog" AS PERMISSIVE FOR ALL TO PUBLIC USING (is_current_user_admin());

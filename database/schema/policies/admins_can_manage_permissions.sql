-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/role_permissions.sql

-- create policy "Admins can manage permissions"
CREATE POLICY "Admins can manage permissions" ON "role_permissions" AS PERMISSIVE FOR ALL TO PUBLIC USING (is_current_user_admin());

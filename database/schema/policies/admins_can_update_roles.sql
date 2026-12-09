-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/user_roles.sql

-- create policy "Admins can update roles"
CREATE POLICY "Admins can update roles" ON "user_roles" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (is_current_user_admin());

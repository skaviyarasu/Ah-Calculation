-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/user_roles.sql

-- create policy "Admins can delete roles"
CREATE POLICY "Admins can delete roles" ON "user_roles" AS PERMISSIVE FOR DELETE TO PUBLIC USING (is_current_user_admin());

-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/user_roles.sql

-- create policy "Admins can insert roles"
CREATE POLICY "Admins can insert roles" ON "user_roles" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (is_current_user_admin());

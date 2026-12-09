-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/user_roles.sql

-- create policy "Admins can view all roles"
CREATE POLICY "Admins can view all roles" ON "user_roles" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((auth.uid() = user_id) OR is_current_user_admin());

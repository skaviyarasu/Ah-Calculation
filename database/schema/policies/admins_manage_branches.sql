-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/branches.sql

-- create policy "Admins manage branches"
CREATE POLICY "Admins manage branches" ON "branches" AS PERMISSIVE FOR ALL TO PUBLIC USING (is_current_user_admin());

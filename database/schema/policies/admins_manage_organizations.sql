-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/organizations.sql

-- create policy "Admins manage organizations"
CREATE POLICY "Admins manage organizations" ON "organizations" AS PERMISSIVE FOR ALL TO PUBLIC USING (is_current_user_admin());

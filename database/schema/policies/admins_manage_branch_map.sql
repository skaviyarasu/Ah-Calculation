-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/user_branch_map.sql

-- create policy "Admins manage branch map"
CREATE POLICY "Admins manage branch map" ON "user_branch_map" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (is_current_user_admin());

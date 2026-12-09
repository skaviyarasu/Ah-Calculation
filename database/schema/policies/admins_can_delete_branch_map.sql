-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/user_branch_map.sql

-- create policy "Admins can delete branch map"
CREATE POLICY "Admins can delete branch map" ON "user_branch_map" AS PERMISSIVE FOR DELETE TO PUBLIC USING (is_current_user_admin());

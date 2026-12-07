-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/user_branch_map.sql

-- create policy "Admins view all branch map"
CREATE POLICY "Admins view all branch map" ON "user_branch_map" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((auth.uid() = user_id) OR is_current_user_admin());

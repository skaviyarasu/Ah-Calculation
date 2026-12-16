-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/sp_goals.sql

-- create policy "Own goals readable"
CREATE POLICY "Own goals readable" ON "sp_goals" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR is_current_user_admin());

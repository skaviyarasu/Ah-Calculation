-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/sp_goal_plans.sql

-- create policy "Goal plans moved"
CREATE POLICY "Goal plans moved" ON "sp_goal_plans" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((owner_id = auth.uid()) OR is_current_user_admin()) WITH CHECK ((owner_id = auth.uid()) OR is_current_user_admin());

-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/sp_goal_plans.sql

-- create policy "Own goal plans readable"
CREATE POLICY "Own goal plans readable" ON "sp_goal_plans" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR is_current_user_admin());

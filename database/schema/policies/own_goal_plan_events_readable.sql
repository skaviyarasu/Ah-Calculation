-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../tables/sp_goal_plan_events.sql

-- create policy "Own goal plan events readable"
CREATE POLICY "Own goal plan events readable" ON "sp_goal_plan_events" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR is_current_user_admin());

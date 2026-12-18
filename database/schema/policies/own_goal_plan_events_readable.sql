-- atlas:import ../functions/sp_is_sales_admin.sql
-- atlas:import ../tables/sp_goal_plan_events.sql

-- create policy "Own goal plan events readable"
CREATE POLICY "Own goal plan events readable" ON "sp_goal_plan_events" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR sp_is_sales_admin());

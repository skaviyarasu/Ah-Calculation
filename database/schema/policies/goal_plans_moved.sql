-- atlas:import ../functions/sp_is_sales_admin.sql
-- atlas:import ../tables/sp_goal_plans.sql

-- create policy "Goal plans moved"
CREATE POLICY "Goal plans moved" ON "sp_goal_plans" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((owner_id = auth.uid()) OR sp_is_sales_admin()) WITH CHECK ((owner_id = auth.uid()) OR sp_is_sales_admin());

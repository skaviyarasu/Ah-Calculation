-- atlas:import ../functions/sp_is_sales_admin.sql
-- atlas:import ../tables/sp_goal_plans.sql

-- create policy "Own goal plans readable"
CREATE POLICY "Own goal plans readable" ON "sp_goal_plans" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR sp_is_sales_admin());

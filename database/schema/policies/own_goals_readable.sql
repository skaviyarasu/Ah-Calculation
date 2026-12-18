-- atlas:import ../functions/sp_is_sales_admin.sql
-- atlas:import ../tables/sp_goals.sql

-- create policy "Own goals readable"
CREATE POLICY "Own goals readable" ON "sp_goals" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR sp_is_sales_admin());

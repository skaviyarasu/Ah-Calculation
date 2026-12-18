-- atlas:import ../functions/sp_is_sales_admin.sql
-- atlas:import ../tables/sp_target_history.sql

-- create policy "Own target history readable"
CREATE POLICY "Own target history readable" ON "sp_target_history" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR sp_is_sales_admin());

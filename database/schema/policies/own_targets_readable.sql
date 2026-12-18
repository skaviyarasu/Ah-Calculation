-- atlas:import ../functions/sp_is_sales_admin.sql
-- atlas:import ../tables/sp_targets.sql

-- create policy "Own targets readable"
CREATE POLICY "Own targets readable" ON "sp_targets" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR sp_is_sales_admin());

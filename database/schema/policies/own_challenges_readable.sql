-- atlas:import ../functions/sp_is_sales_admin.sql
-- atlas:import ../tables/sp_challenges.sql

-- create policy "Own challenges readable"
CREATE POLICY "Own challenges readable" ON "sp_challenges" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR sp_is_sales_admin());

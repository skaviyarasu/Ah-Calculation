-- atlas:import ../functions/sp_is_sales_admin.sql
-- atlas:import ../tables/sp_activities.sql

-- create policy "Own sales activities readable"
CREATE POLICY "Own sales activities readable" ON "sp_activities" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR sp_is_sales_admin());

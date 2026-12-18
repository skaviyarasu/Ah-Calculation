-- atlas:import ../functions/sp_is_sales_admin.sql
-- atlas:import ../tables/sp_targets.sql

-- create policy "Targets managed by admin"
CREATE POLICY "Targets managed by admin" ON "sp_targets" AS PERMISSIVE FOR ALL TO PUBLIC USING (sp_is_sales_admin()) WITH CHECK (sp_is_sales_admin());

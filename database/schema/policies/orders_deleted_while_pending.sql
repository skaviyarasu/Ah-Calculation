-- atlas:import ../functions/sp_is_sales_admin.sql
-- atlas:import ../functions/sp_lead_owner_ok.sql
-- atlas:import ../tables/sp_orders.sql

-- create policy "Orders deleted while pending"
CREATE POLICY "Orders deleted while pending" ON "sp_orders" AS PERMISSIVE FOR DELETE TO PUBLIC USING (sp_is_sales_admin() OR (sp_lead_owner_ok(owner_id) AND (validation = 'pending'::text)));

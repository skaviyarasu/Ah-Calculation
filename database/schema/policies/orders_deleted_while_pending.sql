-- atlas:import ../functions/is_current_user_admin.sql
-- atlas:import ../functions/sp_lead_owner_ok.sql
-- atlas:import ../tables/sp_orders.sql

-- create policy "Orders deleted while pending"
CREATE POLICY "Orders deleted while pending" ON "sp_orders" AS PERMISSIVE FOR DELETE TO PUBLIC USING (is_current_user_admin() OR (sp_lead_owner_ok(owner_id) AND (validation = 'pending'::text)));

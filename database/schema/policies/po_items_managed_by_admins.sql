-- atlas:import ../tables/inv_purchase_order_items.sql
-- atlas:import ../tables/user_roles.sql

-- create policy "PO items managed by admins"
CREATE POLICY "PO items managed by admins" ON "inv_purchase_order_items" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));

-- atlas:import ../tables/goods_receipt_items.sql
-- atlas:import ../tables/user_roles.sql

-- create policy "Receipt items managed by admins"
CREATE POLICY "Receipt items managed by admins" ON "goods_receipt_items" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));

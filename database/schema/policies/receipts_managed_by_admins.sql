-- atlas:import ../tables/goods_receipts.sql
-- atlas:import ../tables/user_roles.sql

-- create policy "Receipts managed by admins"
CREATE POLICY "Receipts managed by admins" ON "goods_receipts" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));

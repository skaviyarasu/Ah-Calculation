-- atlas:import ../tables/inventory_suppliers.sql
-- atlas:import ../tables/user_roles.sql

-- create policy "Suppliers managed by admins"
CREATE POLICY "Suppliers managed by admins" ON "inventory_suppliers" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));

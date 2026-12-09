-- atlas:import ../tables/inventory_stock_levels.sql
-- atlas:import ../tables/user_roles.sql

-- create policy "Stock levels managed by admins"
CREATE POLICY "Stock levels managed by admins" ON "inventory_stock_levels" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));

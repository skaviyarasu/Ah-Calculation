-- atlas:import ../tables/inventory_items.sql
-- atlas:import ../tables/user_roles.sql

-- create policy "Only admins can delete inventory items"
CREATE POLICY "Only admins can delete inventory items" ON "inventory_items" AS PERMISSIVE FOR DELETE TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = 'admin'::text))));

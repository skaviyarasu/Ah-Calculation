-- atlas:import ../tables/inventory_items.sql
-- atlas:import ../tables/user_roles.sql

-- create policy "Admins and creators can update inventory items"
CREATE POLICY "Admins and creators can update inventory items" ON "inventory_items" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));

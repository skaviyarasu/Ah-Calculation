-- atlas:import ../tables/inventory_locations.sql
-- atlas:import ../tables/user_roles.sql

-- create policy "Locations managed by admins"
CREATE POLICY "Locations managed by admins" ON "inventory_locations" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));

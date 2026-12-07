-- atlas:import ../tables/inventory_transactions.sql
-- atlas:import ../tables/user_roles.sql

-- create policy "Only admins can modify inventory transactions"
CREATE POLICY "Only admins can modify inventory transactions" ON "inventory_transactions" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = 'admin'::text))));

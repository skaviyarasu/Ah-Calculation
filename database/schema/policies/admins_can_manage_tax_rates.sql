-- atlas:import ../tables/tax_rates.sql
-- atlas:import ../tables/user_roles.sql

-- create policy "Admins can manage tax rates"
CREATE POLICY "Admins can manage tax rates" ON "tax_rates" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = 'admin'::text))));

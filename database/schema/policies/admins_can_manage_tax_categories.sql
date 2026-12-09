-- atlas:import ../tables/tax_categories.sql
-- atlas:import ../tables/user_roles.sql

-- create policy "Admins can manage tax categories"
CREATE POLICY "Admins can manage tax categories" ON "tax_categories" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = 'admin'::text))));

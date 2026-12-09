-- atlas:import ../tables/invoices.sql
-- atlas:import ../tables/user_roles.sql

-- create policy "Admins can delete invoices"
CREATE POLICY "Admins can delete invoices" ON "invoices" AS PERMISSIVE FOR DELETE TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = 'admin'::text))));

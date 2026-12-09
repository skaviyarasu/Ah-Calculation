-- atlas:import ../tables/sales_transactions.sql
-- atlas:import ../tables/user_roles.sql

-- create policy "Admins can delete sales transactions"
CREATE POLICY "Admins can delete sales transactions" ON "sales_transactions" AS PERMISSIVE FOR DELETE TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = 'admin'::text))));

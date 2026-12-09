-- atlas:import ../tables/bank_reconciliations.sql
-- atlas:import ../tables/user_roles.sql

-- create policy "Admins and creators can manage bank reconciliations"
CREATE POLICY "Admins and creators can manage bank reconciliations" ON "bank_reconciliations" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS ( SELECT 1
   FROM user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role = ANY (ARRAY['admin'::text, 'creator'::text])))));

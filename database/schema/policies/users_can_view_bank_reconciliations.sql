-- atlas:import ../tables/bank_reconciliations.sql

-- create policy "Users can view bank reconciliations"
CREATE POLICY "Users can view bank reconciliations" ON "bank_reconciliations" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);

-- atlas:import ../functions/mk_can.sql
-- atlas:import ../tables/mk_expos.sql

-- create policy "Expos changed"
CREATE POLICY "Expos changed" ON "mk_expos" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (mk_can('admin_marketing')) WITH CHECK (mk_can('admin_marketing'));

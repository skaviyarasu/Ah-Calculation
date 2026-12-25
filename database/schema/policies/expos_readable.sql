-- atlas:import ../functions/mk_can.sql
-- atlas:import ../tables/mk_expos.sql

-- create policy "Expos readable"
CREATE POLICY "Expos readable" ON "mk_expos" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mk_can('record_expo_leads'));

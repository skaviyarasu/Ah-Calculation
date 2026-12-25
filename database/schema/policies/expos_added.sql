-- atlas:import ../functions/mk_can.sql
-- atlas:import ../tables/mk_expos.sql

-- create policy "Expos added"
CREATE POLICY "Expos added" ON "mk_expos" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (mk_can('admin_marketing'));

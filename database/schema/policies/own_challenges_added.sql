-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_challenges.sql

-- create policy "Own challenges added"
CREATE POLICY "Own challenges added" ON "sp_challenges" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((owner_id = auth.uid()) AND sp_can('use_price_calculator'::text));

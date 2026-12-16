-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_goals.sql

-- create policy "Own goals written"
CREATE POLICY "Own goals written" ON "sp_goals" AS PERMISSIVE FOR ALL TO PUBLIC USING ((owner_id = auth.uid()) AND sp_can('use_price_calculator'::text)) WITH CHECK ((owner_id = auth.uid()) AND sp_can('use_price_calculator'::text));

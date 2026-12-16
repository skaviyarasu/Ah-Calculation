-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_activities.sql

-- create policy "Own sales activities written"
CREATE POLICY "Own sales activities written" ON "sp_activities" AS PERMISSIVE FOR ALL TO PUBLIC USING ((owner_id = auth.uid()) AND sp_can('use_price_calculator'::text)) WITH CHECK ((owner_id = auth.uid()) AND sp_can('use_price_calculator'::text));

-- atlas:import ../functions/sp_can.sql
-- atlas:import ../tables/sp_goal_plans.sql

-- create policy "Own goal plans added"
CREATE POLICY "Own goal plans added" ON "sp_goal_plans" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((owner_id = auth.uid()) AND sp_can('use_price_calculator'::text));

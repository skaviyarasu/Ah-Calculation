-- atlas:import ../tables/estimates.sql

-- create policy "Users can view estimates"
CREATE POLICY "Users can view estimates" ON "estimates" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);

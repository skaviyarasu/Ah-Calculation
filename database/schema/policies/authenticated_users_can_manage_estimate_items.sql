-- atlas:import ../tables/estimate_items.sql

-- create policy "Authenticated users can manage estimate items"
CREATE POLICY "Authenticated users can manage estimate items" ON "estimate_items" AS PERMISSIVE FOR ALL TO PUBLIC USING (auth.role() = 'authenticated'::text);

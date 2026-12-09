-- atlas:import ../tables/estimates.sql

-- create policy "Authenticated users can insert estimates"
CREATE POLICY "Authenticated users can insert estimates" ON "estimates" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (auth.role() = 'authenticated'::text);

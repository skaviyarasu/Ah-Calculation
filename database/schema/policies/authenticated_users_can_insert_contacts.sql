-- atlas:import ../tables/contacts.sql

-- create policy "Authenticated users can insert contacts"
CREATE POLICY "Authenticated users can insert contacts" ON "contacts" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (auth.role() = 'authenticated'::text);

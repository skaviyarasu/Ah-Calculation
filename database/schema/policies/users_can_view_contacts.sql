-- atlas:import ../tables/contacts.sql

-- create policy "Users can view contacts"
CREATE POLICY "Users can view contacts" ON "contacts" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.role() = 'authenticated'::text);

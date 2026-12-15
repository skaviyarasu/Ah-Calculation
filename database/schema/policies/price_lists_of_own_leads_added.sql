-- atlas:import ../tables/sp_leads.sql
-- atlas:import ../tables/sp_price_lists.sql

-- create policy "Price lists of own leads added"
CREATE POLICY "Price lists of own leads added" ON "sp_price_lists" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((made_by = auth.uid()) AND (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_price_lists.lead_id)));

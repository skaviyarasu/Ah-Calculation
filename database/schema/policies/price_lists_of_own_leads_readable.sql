-- atlas:import ../tables/sp_leads.sql
-- atlas:import ../tables/sp_price_lists.sql

-- create policy "Price lists of own leads readable"
CREATE POLICY "Price lists of own leads readable" ON "sp_price_lists" AS PERMISSIVE FOR SELECT TO PUBLIC USING (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_price_lists.lead_id));

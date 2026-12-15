-- atlas:import ../tables/sp_leads.sql
-- atlas:import ../tables/sp_lead_packs.sql

-- create policy "Own lead packs"
CREATE POLICY "Own lead packs" ON "sp_lead_packs" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_lead_packs.lead_id)) WITH CHECK (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_lead_packs.lead_id));

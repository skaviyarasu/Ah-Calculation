-- atlas:import ../tables/sp_leads.sql
-- atlas:import ../tables/sp_lead_needs.sql

-- create policy "Own lead needs"
CREATE POLICY "Own lead needs" ON "sp_lead_needs" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_lead_needs.lead_id)) WITH CHECK (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_lead_needs.lead_id));

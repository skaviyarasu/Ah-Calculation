-- atlas:import ../tables/sp_leads.sql
-- atlas:import ../tables/sp_lead_stage_log.sql

-- create policy "Stage log of own leads readable"
CREATE POLICY "Stage log of own leads readable" ON "sp_lead_stage_log" AS PERMISSIVE FOR SELECT TO PUBLIC USING (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_lead_stage_log.lead_id));

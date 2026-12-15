-- atlas:import ../functions/sp_lead_owner_ok.sql
-- atlas:import ../tables/sp_leads.sql

-- create policy "Own leads"
CREATE POLICY "Own leads" ON "sp_leads" AS PERMISSIVE FOR ALL TO PUBLIC USING (sp_lead_owner_ok(owner_id)) WITH CHECK (sp_lead_owner_ok(owner_id));

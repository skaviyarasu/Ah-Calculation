-- atlas:import ../functions/sp_lead_owner_ok.sql
-- atlas:import ../tables/sp_challenges.sql

-- create policy "Challenges updated"
CREATE POLICY "Challenges updated" ON "sp_challenges" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (sp_lead_owner_ok(owner_id)) WITH CHECK (sp_lead_owner_ok(owner_id));

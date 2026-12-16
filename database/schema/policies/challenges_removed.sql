-- atlas:import ../functions/sp_lead_owner_ok.sql
-- atlas:import ../tables/sp_challenges.sql

-- create policy "Challenges removed"
CREATE POLICY "Challenges removed" ON "sp_challenges" AS PERMISSIVE FOR DELETE TO PUBLIC USING (sp_lead_owner_ok(owner_id));

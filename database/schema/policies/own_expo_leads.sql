-- atlas:import ../functions/mk_expo_lead_ok.sql
-- atlas:import ../tables/mk_expo_leads.sql

-- create policy "Own expo leads"
CREATE POLICY "Own expo leads" ON "mk_expo_leads" AS PERMISSIVE FOR ALL TO PUBLIC USING (mk_expo_lead_ok(owner_id)) WITH CHECK (mk_expo_lead_ok(owner_id));

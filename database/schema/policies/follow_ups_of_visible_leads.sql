-- atlas:import ../tables/mk_expo_lead_follow_ups.sql

-- create policy "Follow-ups of visible leads"
CREATE POLICY "Follow-ups of visible leads" ON "mk_expo_lead_follow_ups" AS PERMISSIVE FOR SELECT TO PUBLIC USING (EXISTS (SELECT 1 FROM mk_expo_leads l WHERE (l.id = mk_expo_lead_follow_ups.lead_id)));

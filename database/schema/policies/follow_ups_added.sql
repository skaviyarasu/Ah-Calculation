-- atlas:import ../tables/mk_expo_lead_follow_ups.sql

-- create policy "Follow-ups added"
CREATE POLICY "Follow-ups added" ON "mk_expo_lead_follow_ups" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((recorded_by = auth.uid()) AND (EXISTS (SELECT 1 FROM mk_expo_leads l WHERE (l.id = mk_expo_lead_follow_ups.lead_id))));

-- atlas:import ../functions/sp_lead_owner_ok.sql
-- atlas:import ../tables/sp_leads.sql
-- atlas:import ../tables/sp_orders.sql

-- create policy "Orders of own leads updated"
CREATE POLICY "Orders of own leads updated" ON "sp_orders" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (sp_lead_owner_ok(owner_id) OR (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_orders.lead_id))) WITH CHECK (sp_lead_owner_ok(owner_id) OR (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_orders.lead_id)));

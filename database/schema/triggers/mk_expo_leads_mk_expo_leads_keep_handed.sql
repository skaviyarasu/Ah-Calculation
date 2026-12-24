-- atlas:import ../tables/mk_expo_leads.sql
-- atlas:import ../functions/mk_expo_leads_keep_handed.sql

-- create trigger "mk_expo_leads_keep_handed"
CREATE TRIGGER "mk_expo_leads_keep_handed" BEFORE DELETE ON "mk_expo_leads" FOR EACH ROW EXECUTE FUNCTION "mk_expo_leads_keep_handed"();

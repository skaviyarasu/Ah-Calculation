-- atlas:import ../functions/mk_expo_leads_stamp.sql
-- atlas:import ../tables/mk_expo_leads.sql

-- create trigger "mk_expo_leads_stamp"
CREATE TRIGGER "mk_expo_leads_stamp" BEFORE UPDATE ON "mk_expo_leads" FOR EACH ROW EXECUTE FUNCTION "mk_expo_leads_stamp"();

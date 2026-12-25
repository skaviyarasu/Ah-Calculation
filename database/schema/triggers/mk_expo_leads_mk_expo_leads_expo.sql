-- atlas:import ../functions/mk_expo_leads_expo.sql
-- atlas:import ../tables/mk_expo_leads.sql

-- create trigger "mk_expo_leads_expo"
CREATE TRIGGER "mk_expo_leads_expo" BEFORE INSERT OR UPDATE OF "expo_id" ON "mk_expo_leads" FOR EACH ROW EXECUTE FUNCTION "mk_expo_leads_expo"();

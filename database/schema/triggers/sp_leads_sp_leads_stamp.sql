-- atlas:import ../functions/sp_leads_stamp.sql
-- atlas:import ../tables/sp_leads.sql

-- create trigger "sp_leads_stamp"
CREATE TRIGGER "sp_leads_stamp" BEFORE INSERT OR UPDATE ON "sp_leads" FOR EACH ROW EXECUTE FUNCTION "sp_leads_stamp"();

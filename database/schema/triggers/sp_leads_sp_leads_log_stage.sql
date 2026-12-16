-- atlas:import ../functions/sp_leads_log_stage.sql
-- atlas:import ../tables/sp_leads.sql

-- create trigger "sp_leads_log_stage"
CREATE TRIGGER "sp_leads_log_stage" AFTER INSERT OR UPDATE ON "sp_leads" FOR EACH ROW EXECUTE FUNCTION "sp_leads_log_stage"();

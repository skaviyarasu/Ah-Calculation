-- atlas:import ../functions/sp_warranty_rates_log.sql
-- atlas:import ../tables/sp_warranty_rates.sql

-- create trigger "sp_warranty_rates_log"
CREATE TRIGGER "sp_warranty_rates_log" AFTER INSERT OR DELETE OR UPDATE ON "sp_warranty_rates" FOR EACH ROW EXECUTE FUNCTION "sp_warranty_rates_log"();

-- atlas:import ../functions/sp_rates_log.sql
-- atlas:import ../tables/sp_rates.sql

-- create trigger "sp_rates_log"
CREATE TRIGGER "sp_rates_log" AFTER INSERT OR DELETE OR UPDATE ON "sp_rates" FOR EACH ROW EXECUTE FUNCTION "sp_rates_log"();

-- atlas:import ../functions/sp_dealer_prices_log.sql
-- atlas:import ../tables/sp_dealer_prices.sql

-- create trigger "sp_dealer_prices_log"
CREATE TRIGGER "sp_dealer_prices_log" AFTER INSERT OR DELETE OR UPDATE ON "sp_dealer_prices" FOR EACH ROW EXECUTE FUNCTION "sp_dealer_prices_log"();

-- atlas:import ../functions/sp_dealer_prices_stamp.sql
-- atlas:import ../tables/sp_dealer_prices.sql

-- create trigger "sp_dealer_prices_stamp"
CREATE TRIGGER "sp_dealer_prices_stamp" BEFORE INSERT OR UPDATE ON "sp_dealer_prices" FOR EACH ROW EXECUTE FUNCTION "sp_dealer_prices_stamp"();

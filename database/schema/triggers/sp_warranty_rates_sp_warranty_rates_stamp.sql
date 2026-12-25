-- atlas:import ../functions/sp_rates_stamp.sql
-- atlas:import ../tables/sp_warranty_rates.sql

-- create trigger "sp_warranty_rates_stamp"
CREATE TRIGGER "sp_warranty_rates_stamp" BEFORE INSERT OR UPDATE ON "sp_warranty_rates" FOR EACH ROW EXECUTE FUNCTION "sp_rates_stamp"();

-- atlas:import ../functions/vs_vehicles_before_write.sql
-- atlas:import ../tables/vs_vehicles.sql

-- create trigger "vs_vehicles_before_write"
CREATE TRIGGER "vs_vehicles_before_write" BEFORE INSERT OR UPDATE ON "vs_vehicles" FOR EACH ROW EXECUTE FUNCTION "vs_vehicles_before_write"();

-- atlas:import ../functions/vs_units_before_write.sql
-- atlas:import ../tables/vs_units.sql

-- create trigger "vs_units_before_write"
CREATE TRIGGER "vs_units_before_write" BEFORE INSERT OR UPDATE ON "vs_units" FOR EACH ROW EXECUTE FUNCTION "vs_units_before_write"();

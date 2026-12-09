-- atlas:import ../functions/vs_service_types_before_write.sql
-- atlas:import ../tables/vs_service_types.sql

-- create trigger "vs_service_types_before_write"
CREATE TRIGGER "vs_service_types_before_write" BEFORE INSERT OR UPDATE ON "vs_service_types" FOR EACH ROW EXECUTE FUNCTION "vs_service_types_before_write"();

-- atlas:import ../functions/vs_service_types_add_other.sql
-- atlas:import ../tables/vs_service_types.sql

-- create trigger "vs_service_types_add_other"
CREATE TRIGGER "vs_service_types_add_other" AFTER INSERT ON "vs_service_types" FOR EACH ROW EXECUTE FUNCTION "vs_service_types_add_other"();

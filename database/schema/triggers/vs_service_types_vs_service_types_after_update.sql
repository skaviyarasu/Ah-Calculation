-- atlas:import ../functions/vs_service_types_after_update.sql
-- atlas:import ../tables/vs_service_types.sql

-- create trigger "vs_service_types_after_update"
CREATE TRIGGER "vs_service_types_after_update" AFTER UPDATE OF "phases" ON "vs_service_types" FOR EACH ROW EXECUTE FUNCTION "vs_service_types_after_update"();

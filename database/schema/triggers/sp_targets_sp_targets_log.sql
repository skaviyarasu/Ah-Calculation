-- atlas:import ../functions/sp_targets_log.sql
-- atlas:import ../tables/sp_targets.sql

-- create trigger "sp_targets_log"
CREATE TRIGGER "sp_targets_log" AFTER INSERT OR UPDATE OR DELETE ON "sp_targets" FOR EACH ROW EXECUTE FUNCTION "sp_targets_log"();

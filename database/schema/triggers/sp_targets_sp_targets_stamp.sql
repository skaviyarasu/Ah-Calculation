-- atlas:import ../functions/sp_targets_stamp.sql
-- atlas:import ../tables/sp_targets.sql

-- create trigger "sp_targets_stamp"
CREATE TRIGGER "sp_targets_stamp" BEFORE INSERT OR UPDATE ON "sp_targets" FOR EACH ROW EXECUTE FUNCTION "sp_targets_stamp"();

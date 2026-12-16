-- atlas:import ../functions/sp_rates_stamp.sql
-- atlas:import ../tables/sp_stage_chances.sql

-- create trigger "sp_stage_chances_stamp"
CREATE TRIGGER "sp_stage_chances_stamp" BEFORE UPDATE ON "sp_stage_chances" FOR EACH ROW EXECUTE FUNCTION "sp_rates_stamp"();

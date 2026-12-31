-- atlas:import ../functions/mt_use_pack.sql

-- create trigger "mt_use_pack"
CREATE TRIGGER "mt_use_pack" AFTER INSERT ON "mf_stage_logs" FOR EACH ROW EXECUTE FUNCTION "mt_use_pack"();

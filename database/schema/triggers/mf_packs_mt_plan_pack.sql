-- atlas:import ../functions/mt_plan_pack.sql

-- create trigger "mt_plan_pack"
CREATE TRIGGER "mt_plan_pack" AFTER INSERT ON "mf_packs" FOR EACH ROW EXECUTE FUNCTION "mt_plan_pack"();

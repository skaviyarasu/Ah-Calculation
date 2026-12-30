-- atlas:import ../functions/sm_follow_pack.sql

-- create trigger "sm_follow_pack"
CREATE TRIGGER "sm_follow_pack" AFTER UPDATE OF "stage_id", "status" ON "mf_packs" FOR EACH ROW WHEN ((old.stage_id IS DISTINCT FROM new.stage_id) OR (old.status IS DISTINCT FROM new.status)) EXECUTE FUNCTION "sm_follow_pack"();

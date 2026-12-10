-- atlas:import ../functions/vs_kaizens_before_update.sql
-- atlas:import ../tables/vs_kaizens.sql

-- create trigger "vs_kaizens_before_update"
CREATE TRIGGER "vs_kaizens_before_update" BEFORE UPDATE ON "vs_kaizens" FOR EACH ROW EXECUTE FUNCTION "vs_kaizens_before_update"();

-- atlas:import ../functions/sp_challenges_guard.sql
-- atlas:import ../tables/sp_challenges.sql

-- create trigger "sp_challenges_guard"
CREATE TRIGGER "sp_challenges_guard" BEFORE INSERT OR UPDATE OR DELETE ON "sp_challenges" FOR EACH ROW EXECUTE FUNCTION "sp_challenges_guard"();

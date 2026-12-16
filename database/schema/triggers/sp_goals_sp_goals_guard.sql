-- atlas:import ../functions/sp_goals_guard.sql
-- atlas:import ../tables/sp_goals.sql

-- create trigger "sp_goals_guard"
CREATE TRIGGER "sp_goals_guard" BEFORE INSERT OR UPDATE OR DELETE ON "sp_goals" FOR EACH ROW EXECUTE FUNCTION "sp_goals_guard"();

-- atlas:import ../functions/sp_goal_plans_guard.sql
-- atlas:import ../tables/sp_goal_plans.sql

-- create trigger "sp_goal_plans_guard"
CREATE TRIGGER "sp_goal_plans_guard" BEFORE INSERT OR UPDATE ON "sp_goal_plans" FOR EACH ROW EXECUTE FUNCTION "sp_goal_plans_guard"();

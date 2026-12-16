-- atlas:import ../functions/sp_goal_plans_log.sql
-- atlas:import ../tables/sp_goal_plans.sql

-- create trigger "sp_goal_plans_log"
CREATE TRIGGER "sp_goal_plans_log" AFTER INSERT OR UPDATE ON "sp_goal_plans" FOR EACH ROW EXECUTE FUNCTION "sp_goal_plans_log"();

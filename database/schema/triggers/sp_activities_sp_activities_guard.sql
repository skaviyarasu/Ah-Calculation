-- atlas:import ../functions/sp_activities_guard.sql
-- atlas:import ../tables/sp_activities.sql

-- create trigger "sp_activities_guard"
CREATE TRIGGER "sp_activities_guard" BEFORE INSERT OR UPDATE OR DELETE ON "sp_activities" FOR EACH ROW EXECUTE FUNCTION "sp_activities_guard"();

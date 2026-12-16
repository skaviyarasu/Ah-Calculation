-- atlas:import ../functions/sp_activities_log_reschedule.sql
-- atlas:import ../tables/sp_activities.sql

-- create trigger "sp_activities_log_reschedule"
CREATE TRIGGER "sp_activities_log_reschedule" AFTER UPDATE ON "sp_activities" FOR EACH ROW EXECUTE FUNCTION "sp_activities_log_reschedule"();

-- atlas:import ../functions/update_updated_at_column.sql
-- atlas:import ../tables/battery_optimization_jobs.sql

-- create trigger "update_battery_optimization_jobs_updated_at"
CREATE TRIGGER "update_battery_optimization_jobs_updated_at" BEFORE UPDATE ON "battery_optimization_jobs" FOR EACH ROW EXECUTE FUNCTION "update_updated_at_column"();

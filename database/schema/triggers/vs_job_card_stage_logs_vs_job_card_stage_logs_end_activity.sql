-- atlas:import ../functions/vs_job_card_stage_logs_end_activity.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql

-- create trigger "vs_job_card_stage_logs_end_activity"
CREATE TRIGGER "vs_job_card_stage_logs_end_activity" AFTER INSERT OR UPDATE OF "ended_at", "technician_id" ON "vs_job_card_stage_logs" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_stage_logs_end_activity"();

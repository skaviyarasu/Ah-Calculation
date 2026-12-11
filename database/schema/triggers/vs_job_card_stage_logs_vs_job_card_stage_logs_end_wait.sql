-- atlas:import ../functions/vs_job_card_waits_end.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql

-- create trigger "vs_job_card_stage_logs_end_wait"
CREATE TRIGGER "vs_job_card_stage_logs_end_wait" AFTER INSERT ON "vs_job_card_stage_logs" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_waits_end"();

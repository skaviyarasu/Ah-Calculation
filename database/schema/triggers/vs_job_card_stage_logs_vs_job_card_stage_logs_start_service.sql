-- atlas:import ../functions/vs_job_card_stage_logs_start_service.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql

-- create trigger "vs_job_card_stage_logs_start_service"
CREATE TRIGGER "vs_job_card_stage_logs_start_service" AFTER INSERT ON "vs_job_card_stage_logs" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_stage_logs_start_service"();

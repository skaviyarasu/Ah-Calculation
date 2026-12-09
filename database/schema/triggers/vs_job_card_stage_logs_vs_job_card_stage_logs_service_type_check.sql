-- atlas:import ../functions/vs_job_card_stage_logs_service_type_check.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql

-- create trigger "vs_job_card_stage_logs_service_type_check"
CREATE TRIGGER "vs_job_card_stage_logs_service_type_check" BEFORE INSERT OR UPDATE ON "vs_job_card_stage_logs" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_stage_logs_service_type_check"();

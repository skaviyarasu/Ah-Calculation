-- atlas:import ../functions/job_card_child_matches_problem.sql
-- atlas:import ../tables/job_card_stage_logs.sql

-- create trigger "job_card_stage_logs_problem_check"
CREATE TRIGGER "job_card_stage_logs_problem_check" BEFORE INSERT OR UPDATE ON "job_card_stage_logs" FOR EACH ROW EXECUTE FUNCTION "job_card_child_matches_problem"();

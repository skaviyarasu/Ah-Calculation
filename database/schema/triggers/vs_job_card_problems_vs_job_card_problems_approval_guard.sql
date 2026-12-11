-- atlas:import ../functions/vs_job_card_problems_approval_guard.sql
-- atlas:import ../tables/vs_job_card_problems.sql

-- create trigger "vs_job_card_problems_approval_guard"
CREATE TRIGGER "vs_job_card_problems_approval_guard" BEFORE INSERT OR UPDATE ON "vs_job_card_problems" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_problems_approval_guard"();

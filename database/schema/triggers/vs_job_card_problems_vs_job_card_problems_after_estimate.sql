-- atlas:import ../functions/vs_job_card_problems_after_estimate.sql
-- atlas:import ../tables/vs_job_card_problems.sql

-- create trigger "vs_job_card_problems_after_estimate"
CREATE TRIGGER "vs_job_card_problems_after_estimate" AFTER UPDATE OF "estimated_hours" ON "vs_job_card_problems" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_problems_after_estimate"();

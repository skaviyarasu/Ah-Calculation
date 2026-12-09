-- atlas:import ../functions/vs_job_card_problems_type_checks.sql
-- atlas:import ../tables/vs_job_card_problems.sql

-- create trigger "vs_job_card_problems_type_checks"
CREATE TRIGGER "vs_job_card_problems_type_checks" AFTER INSERT OR UPDATE OF "problem_type_id" ON "vs_job_card_problems" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_problems_type_checks"();

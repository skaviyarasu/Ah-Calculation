-- atlas:import ../functions/vs_job_card_problems_default_analysis.sql
-- atlas:import ../tables/vs_job_card_problems.sql

-- create trigger "vs_job_card_problems_default_analysis"
CREATE TRIGGER "vs_job_card_problems_default_analysis" BEFORE INSERT OR UPDATE OF "problem_type_id" ON "vs_job_card_problems" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_problems_default_analysis"();

-- atlas:import ../functions/vs_job_card_child_matches_problem.sql
-- atlas:import ../tables/vs_job_card_spares.sql

-- create trigger "vs_job_card_spares_problem_check"
CREATE TRIGGER "vs_job_card_spares_problem_check" BEFORE INSERT OR UPDATE ON "vs_job_card_spares" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_child_matches_problem"();

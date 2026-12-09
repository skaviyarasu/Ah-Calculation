-- atlas:import ../functions/job_card_child_matches_problem.sql
-- atlas:import ../tables/job_card_labour.sql

-- create trigger "job_card_labour_problem_check"
CREATE TRIGGER "job_card_labour_problem_check" BEFORE INSERT OR UPDATE ON "job_card_labour" FOR EACH ROW EXECUTE FUNCTION "job_card_child_matches_problem"();

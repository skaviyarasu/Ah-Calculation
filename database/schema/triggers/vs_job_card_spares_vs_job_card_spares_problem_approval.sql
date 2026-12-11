-- atlas:import ../functions/vs_job_card_charges_problem_approval.sql
-- atlas:import ../tables/vs_job_card_spares.sql

-- create trigger "vs_job_card_spares_problem_approval"
CREATE TRIGGER "vs_job_card_spares_problem_approval" BEFORE INSERT OR UPDATE OF "problem_id" ON "vs_job_card_spares" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_charges_problem_approval"();

-- atlas:import ../functions/vs_job_card_problems_before_delete.sql
-- atlas:import ../tables/vs_job_card_problems.sql

-- create trigger "vs_job_card_problems_before_delete"
CREATE TRIGGER "vs_job_card_problems_before_delete" BEFORE DELETE ON "vs_job_card_problems" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_problems_before_delete"();

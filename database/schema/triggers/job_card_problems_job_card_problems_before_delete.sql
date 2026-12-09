-- atlas:import ../functions/job_card_problems_before_delete.sql
-- atlas:import ../tables/job_card_problems.sql

-- create trigger "job_card_problems_before_delete"
CREATE TRIGGER "job_card_problems_before_delete" BEFORE DELETE ON "job_card_problems" FOR EACH ROW EXECUTE FUNCTION "job_card_problems_before_delete"();

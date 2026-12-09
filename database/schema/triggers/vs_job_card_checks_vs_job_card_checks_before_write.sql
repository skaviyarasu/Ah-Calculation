-- atlas:import ../functions/vs_job_card_checks_before_write.sql
-- atlas:import ../tables/vs_job_card_checks.sql

-- create trigger "vs_job_card_checks_before_write"
CREATE TRIGGER "vs_job_card_checks_before_write" BEFORE INSERT OR UPDATE ON "vs_job_card_checks" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_checks_before_write"();

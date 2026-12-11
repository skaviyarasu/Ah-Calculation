-- atlas:import ../functions/vs_job_card_charges_after_write.sql
-- atlas:import ../tables/vs_job_card_labour.sql

-- create trigger "vs_job_card_labour_after_write"
CREATE TRIGGER "vs_job_card_labour_after_write" AFTER DELETE OR INSERT OR UPDATE ON "vs_job_card_labour" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_charges_after_write"();

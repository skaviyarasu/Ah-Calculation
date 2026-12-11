-- atlas:import ../functions/vs_job_card_charges_after_write.sql
-- atlas:import ../tables/vs_job_card_spares.sql

-- create trigger "vs_job_card_spares_after_write"
CREATE TRIGGER "vs_job_card_spares_after_write" AFTER DELETE OR INSERT OR UPDATE ON "vs_job_card_spares" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_charges_after_write"();

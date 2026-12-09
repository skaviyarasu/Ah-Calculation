-- atlas:import ../functions/vs_job_cards_before_update.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create trigger "vs_job_cards_before_update"
CREATE TRIGGER "vs_job_cards_before_update" BEFORE UPDATE ON "vs_job_cards" FOR EACH ROW EXECUTE FUNCTION "vs_job_cards_before_update"();

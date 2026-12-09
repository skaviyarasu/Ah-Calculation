-- atlas:import ../functions/vs_job_cards_before_insert.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create trigger "vs_job_cards_before_insert"
CREATE TRIGGER "vs_job_cards_before_insert" BEFORE INSERT ON "vs_job_cards" FOR EACH ROW EXECUTE FUNCTION "vs_job_cards_before_insert"();

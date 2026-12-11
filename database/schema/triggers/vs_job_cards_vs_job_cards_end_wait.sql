-- atlas:import ../functions/vs_job_card_waits_end.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create trigger "vs_job_cards_end_wait"
CREATE TRIGGER "vs_job_cards_end_wait" AFTER UPDATE OF "status" ON "vs_job_cards" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_waits_end"();

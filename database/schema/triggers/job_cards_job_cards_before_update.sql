-- atlas:import ../functions/job_cards_before_update.sql
-- atlas:import ../tables/job_cards.sql

-- create trigger "job_cards_before_update"
CREATE TRIGGER "job_cards_before_update" BEFORE UPDATE ON "job_cards" FOR EACH ROW EXECUTE FUNCTION "job_cards_before_update"();

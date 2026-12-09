-- atlas:import ../functions/job_cards_before_insert.sql
-- atlas:import ../tables/job_cards.sql

-- create trigger "job_cards_before_insert"
CREATE TRIGGER "job_cards_before_insert" BEFORE INSERT ON "job_cards" FOR EACH ROW EXECUTE FUNCTION "job_cards_before_insert"();

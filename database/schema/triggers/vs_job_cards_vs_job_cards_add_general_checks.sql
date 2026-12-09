-- atlas:import ../functions/vs_job_cards_add_general_checks.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create trigger "vs_job_cards_add_general_checks"
CREATE TRIGGER "vs_job_cards_add_general_checks" AFTER INSERT ON "vs_job_cards" FOR EACH ROW EXECUTE FUNCTION "vs_job_cards_add_general_checks"();

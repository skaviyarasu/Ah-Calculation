-- atlas:import ../functions/vs_job_cards_track_phase.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create trigger "vs_job_cards_track_phase"
CREATE TRIGGER "vs_job_cards_track_phase" AFTER INSERT OR UPDATE ON "vs_job_cards" FOR EACH ROW EXECUTE FUNCTION "vs_job_cards_track_phase"();

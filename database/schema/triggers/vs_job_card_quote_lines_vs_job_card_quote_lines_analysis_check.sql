-- atlas:import ../functions/vs_job_card_quote_lines_analysis_check.sql
-- atlas:import ../tables/vs_job_card_quote_lines.sql

-- create trigger "vs_job_card_quote_lines_analysis_check"
CREATE TRIGGER "vs_job_card_quote_lines_analysis_check" BEFORE INSERT OR UPDATE ON "vs_job_card_quote_lines" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_quote_lines_analysis_check"();

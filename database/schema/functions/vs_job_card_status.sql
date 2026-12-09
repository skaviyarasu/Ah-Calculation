-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_job_card_status" function
CREATE FUNCTION "vs_job_card_status" ("p_job_card" uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT status FROM vs_job_cards WHERE id = p_job_card; $$;

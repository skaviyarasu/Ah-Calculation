-- atlas:import ../tables/job_cards.sql

-- create "job_card_status" function
CREATE FUNCTION "job_card_status" ("p_job_card" uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT status FROM job_cards WHERE id = p_job_card; $$;

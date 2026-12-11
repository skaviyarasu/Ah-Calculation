-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_job_card_chargeable" function
CREATE FUNCTION "vs_job_card_chargeable" ("p_job_card" uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT EXISTS (SELECT 1 FROM vs_job_cards WHERE id = p_job_card AND status = 'open' AND phase NOT IN ('inspection', 'quotation')); $$;

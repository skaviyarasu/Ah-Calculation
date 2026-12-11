-- atlas:import ../tables/vs_job_card_problems.sql

-- create "vs_job_card_not_ready" function
CREATE FUNCTION "vs_job_card_not_ready" ("p_job_card" uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT count(*)::integer FROM vs_job_card_problems p
   WHERE p.job_card_id = p_job_card
     AND (p.approval = 'pending'
          OR (p.approval = 'approved' AND (p.spares_state <> 'in_hand' OR (p.outsourced AND p.outsource_returned_at IS NULL))));
$$;

-- atlas:import ../tables/vs_job_card_checks.sql
-- atlas:import ../tables/vs_job_card_problems.sql

-- create "vs_raise_problem_from_check" function
CREATE FUNCTION "vs_raise_problem_from_check" ("p_check" uuid) RETURNS uuid LANGUAGE plpgsql SET "search_path" = public AS $$
DECLARE
  chk vs_job_card_checks%ROWTYPE;
  new_id UUID;
BEGIN
  SELECT * INTO chk FROM vs_job_card_checks WHERE id = p_check FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Check not found'; END IF;
  IF chk.result IS DISTINCT FROM 'not_ok' THEN RAISE EXCEPTION 'Only a Not OK check can be raised as a problem'; END IF;
  IF chk.raised_problem_id IS NOT NULL THEN RAISE EXCEPTION 'This check has already been raised as a problem'; END IF;
  INSERT INTO vs_job_card_problems (job_card_id, description, source, sort_order)
  SELECT chk.job_card_id,
         -- A question reads "Is there water inside? Yes: ...".
         chk.label || CASE WHEN chk.answer_format = 'yes_no' THEN ' ' || initcap(chk.problem_answer) ELSE '' END || COALESCE(': ' || NULLIF(trim(chk.notes), ''), ''),
         'inspection',
         COALESCE(max(p.sort_order), 0) + 1
  FROM vs_job_card_problems p WHERE p.job_card_id = chk.job_card_id
  RETURNING id INTO new_id;
  UPDATE vs_job_card_checks SET raised_problem_id = new_id WHERE id = p_check;
  RETURN new_id;
END;
$$;

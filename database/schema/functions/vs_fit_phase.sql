-- create "vs_fit_phase" function
CREATE FUNCTION "vs_fit_phase" ("p_phases" text[], "p_phase" text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
-- p_phase if the service type uses it, else the next phase it uses, else its last one.
  SELECT CASE
    WHEN p_phase = ANY (p_phases) THEN p_phase
    ELSE coalesce(
      (SELECT p FROM unnest(p_phases) AS p
       WHERE array_position(ARRAY['inspection', 'quotation', 'planning', 'scheduled', 'in_service'], p)
           > coalesce(array_position(ARRAY['inspection', 'quotation', 'planning', 'scheduled', 'in_service'], p_phase), 0)
       ORDER BY array_position(ARRAY['inspection', 'quotation', 'planning', 'scheduled', 'in_service'], p)
       LIMIT 1),
      p_phases[cardinality(p_phases)])
  END
$$;

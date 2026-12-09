-- create "vs_job_cards_before_insert" function
CREATE FUNCTION "vs_job_cards_before_insert" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.job_card_no IS NULL OR NEW.job_card_no = '' THEN
    NEW.job_card_no := 'JC-' || to_char(timezone('utc', now()), 'YYYY') || '-' || lpad(nextval('vs_job_card_no_seq')::TEXT, 4, '0');
  END IF;
  NEW.status := 'open';
  NEW.phase := 'inspection';
  NEW.vehicle_reg_no := upper(trim(NEW.vehicle_reg_no));
  RETURN NEW;
END;
$$;

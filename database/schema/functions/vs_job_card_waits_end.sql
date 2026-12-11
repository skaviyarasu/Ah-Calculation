-- atlas:import ../tables/vs_job_card_waits.sql

-- create "vs_job_card_waits_end" function
CREATE FUNCTION "vs_job_card_waits_end" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'vs_job_cards' THEN
    IF NEW.status <> 'open' AND OLD.status = 'open' THEN
      UPDATE vs_job_card_waits SET ended_at = timezone('utc', now()) WHERE job_card_id = NEW.id AND ended_at IS NULL;
    END IF;
  ELSE
    UPDATE vs_job_card_waits SET ended_at = GREATEST(started_at, NEW.started_at) WHERE job_card_id = NEW.job_card_id AND ended_at IS NULL;
  END IF;
  RETURN NULL;
END;
$$;

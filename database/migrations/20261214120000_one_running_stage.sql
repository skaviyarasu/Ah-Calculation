-- KAN-136: one running stage per technician (BR-SVC-001-17), safe when two starts arrive at the same moment.
-- The trigger checked for another running stage without a lock, so two simultaneous starts (double tap on a slow
-- network, two phones) could both pass. Now the trigger locks per technician before it checks, so the second start
-- waits for the first and gets the usual message; and a unique index guarantees it whatever path the row comes from.

-- Stop, without changing data, if a technician already has more than one running stage: fix those by hand first.
DO $$
DECLARE
  dup text;
BEGIN
  SELECT string_agg(t.name || ' (' || x.running || ' running)', ', ') INTO dup
    FROM (SELECT technician_id, count(*) AS running
            FROM vs_job_card_stage_logs
           WHERE ended_at IS NULL AND technician_id IS NOT NULL
           GROUP BY technician_id HAVING count(*) > 1) x
    JOIN vs_technicians t ON t.id = x.technician_id;
  IF dup IS NOT NULL THEN
    RAISE EXCEPTION 'KAN-136: stop the extra running stages first: %', dup;
  END IF;
END;
$$;

-- At most one running stage per technician.
CREATE UNIQUE INDEX "vs_job_card_stage_logs_one_running_idx" ON "vs_job_card_stage_logs" ("technician_id") WHERE ((ended_at IS NULL) AND (technician_id IS NOT NULL));

-- The check, now under a lock per technician held until the end of the transaction.
CREATE OR REPLACE FUNCTION "vs_job_card_stage_logs_wip_limit" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  other_card text;
  tech_name text;
BEGIN
  IF NEW.technician_id IS NULL OR NEW.ended_at IS NOT NULL THEN RETURN NEW; END IF;
  -- Starts for the same technician queue here; the second one then sees the first (KAN-136).
  PERFORM pg_advisory_xact_lock(hashtextextended('vs_stage_running:' || NEW.technician_id::text, 0));
  SELECT jc.job_card_no INTO other_card
    FROM vs_job_card_stage_logs l JOIN vs_job_cards jc ON jc.id = l.job_card_id
   WHERE l.technician_id = NEW.technician_id AND l.ended_at IS NULL AND l.id <> NEW.id
   LIMIT 1;
  IF other_card IS NOT NULL THEN
    SELECT name INTO tech_name FROM vs_technicians WHERE id = NEW.technician_id;
    RAISE EXCEPTION '% already has a stage running on %; stop it before starting another', COALESCE(tech_name, 'This technician'), other_card;
  END IF;
  RETURN NEW;
END;
$$;

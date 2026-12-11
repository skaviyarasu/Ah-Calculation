-- KAN-104: problem types that never need spares (e.g. an adjustment, a software update).
-- A problem of such a type starts as "Spares in hand / none needed" instead of "Spares not
-- checked", so it does not show as "Blocked: action needed" (TPS: no false andon).
-- Only a problem whose spares were not checked yet is changed; a choice made by hand stays.

ALTER TABLE "vs_problem_types" ADD COLUMN "no_spares_needed" boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN "vs_problem_types"."no_spares_needed" IS 'Default for new problems of this type: no spares needed, so spares start as in hand (KAN-104).';

CREATE OR REPLACE FUNCTION "vs_job_card_problems_default_analysis" () RETURNS trigger LANGUAGE plpgsql SET "search_path" = public AS $$
DECLARE
  none_needed boolean;
BEGIN
  IF NEW.problem_type_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.problem_type_id IS DISTINCT FROM OLD.problem_type_id) THEN
    IF NEW.analysis_started_at IS NULL THEN
      SELECT t.needs_analysis, t.analysis_hours INTO NEW.needs_analysis, NEW.analysis_hours
        FROM vs_problem_types t WHERE t.id = NEW.problem_type_id;
      NEW.needs_analysis := COALESCE(NEW.needs_analysis, false);
    END IF;
    IF NEW.outsource_sent_at IS NULL THEN
      SELECT t.is_outsourced INTO NEW.outsourced FROM vs_problem_types t WHERE t.id = NEW.problem_type_id;
      NEW.outsourced := COALESCE(NEW.outsourced, false);
    END IF;
    IF NEW.spares_state = 'not_checked' THEN
      SELECT t.no_spares_needed INTO none_needed FROM vs_problem_types t WHERE t.id = NEW.problem_type_id;
      IF COALESCE(none_needed, false) THEN
        NEW.spares_state := 'in_hand';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

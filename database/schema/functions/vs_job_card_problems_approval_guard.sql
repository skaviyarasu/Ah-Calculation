-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_service_types.sql

-- create "vs_job_card_problems_approval_guard" function
CREATE FUNCTION "vs_job_card_problems_approval_guard" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF current_setting('vehicle_service.approval', TRUE) IS NOT DISTINCT FROM 'on' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.approval := CASE WHEN EXISTS (
        SELECT 1 FROM vs_job_cards jc JOIN vs_service_types st ON st.id = jc.service_type_id
         WHERE jc.id = NEW.job_card_id AND 'quotation' = ANY (st.phases)
      ) THEN 'pending' ELSE 'approved' END;
    NEW.approval_via := NULL; NEW.approval_note := NULL; NEW.approval_at := NULL; NEW.approval_by := NULL; NEW.approval_quotation_id := NULL;
    RETURN NEW;
  END IF;
  IF NEW.approval IS DISTINCT FROM OLD.approval OR NEW.approval_via IS DISTINCT FROM OLD.approval_via
     OR NEW.approval_note IS DISTINCT FROM OLD.approval_note OR NEW.approval_at IS DISTINCT FROM OLD.approval_at
     OR NEW.approval_by IS DISTINCT FROM OLD.approval_by OR NEW.approval_quotation_id IS DISTINCT FROM OLD.approval_quotation_id THEN
    RAISE EXCEPTION 'Use the Quotation tab to record the customer''s decision';
  END IF;
  RETURN NEW;
END;
$$;

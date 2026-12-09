-- atlas:import vs_fit_phase.sql
-- atlas:import ../tables/vs_job_card_delivery_revisions.sql
-- atlas:import ../tables/vs_service_types.sql

-- create "vs_job_cards_before_update" function
CREATE FUNCTION "vs_job_cards_before_update" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  st vs_service_types%ROWTYPE;
BEGIN
  IF NEW.service_type_id IS DISTINCT FROM OLD.service_type_id THEN
    RAISE EXCEPTION 'The service type of a job card cannot be changed';
  END IF;
  IF current_setting('vehicle_service.status_change', TRUE) IS DISTINCT FROM 'on' THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.completed_at IS DISTINCT FROM OLD.completed_at OR NEW.completed_by IS DISTINCT FROM OLD.completed_by
       OR NEW.closed_at IS DISTINCT FROM OLD.closed_at OR NEW.closed_by IS DISTINCT FROM OLD.closed_by
       OR NEW.job_card_no IS DISTINCT FROM OLD.job_card_no OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'Use complete / close / reopen to change the status of a job card';
    END IF;
    IF NEW.phase IS DISTINCT FROM OLD.phase THEN
      RAISE EXCEPTION 'Use the phase buttons to move a job card to another phase';
    END IF;
    IF NEW.revised_delivery_at IS DISTINCT FROM OLD.revised_delivery_at THEN
      RAISE EXCEPTION 'Use "Revise delivery date" to change the revised delivery date';
    END IF;
    IF NEW.delivered_at IS DISTINCT FROM OLD.delivered_at OR NEW.delivered_by IS DISTINCT FROM OLD.delivered_by THEN
      RAISE EXCEPTION 'Use "Record delivery" to set when the vehicle was delivered';
    END IF;
    IF NEW.expected_delivery_at IS DISTINCT FROM OLD.expected_delivery_at
       AND EXISTS (SELECT 1 FROM vs_job_card_delivery_revisions r WHERE r.job_card_id = OLD.id) THEN
      RAISE EXCEPTION 'The expected delivery date has been revised; use "Revise delivery date" instead';
    END IF;
  END IF;
  SELECT * INTO st FROM vs_service_types WHERE id = NEW.service_type_id;
  NEW.vehicle_reg_no := nullif(upper(trim(NEW.vehicle_reg_no)), '');
  NEW.unit_serial_no := nullif(upper(trim(NEW.unit_serial_no)), '');
  IF st.needs_vehicle AND NEW.vehicle_reg_no IS NULL AND OLD.vehicle_reg_no IS NOT NULL THEN
    RAISE EXCEPTION 'Enter the vehicle registration number';
  END IF;
  IF st.needs_serial AND NEW.unit_serial_no IS NULL AND OLD.unit_serial_no IS NOT NULL THEN
    RAISE EXCEPTION 'Enter the serial number of the unit';
  END IF;
  -- Reopened: back to a phase the service type still uses.
  IF NEW.status = 'open' AND OLD.status <> 'open' THEN
    NEW.phase := vs_fit_phase(st.phases, NEW.phase);
  END IF;
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;

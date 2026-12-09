-- atlas:import ../tables/vs_service_type_counters.sql
-- atlas:import ../tables/vs_service_types.sql

-- create "vs_job_cards_before_insert" function
CREATE FUNCTION "vs_job_cards_before_insert" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  st vs_service_types%ROWTYPE;
  yr INTEGER;
  n INTEGER;
BEGIN
  SELECT * INTO st FROM vs_service_types WHERE id = NEW.service_type_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pick the service type of the job card'; END IF;
  IF NOT st.active THEN RAISE EXCEPTION '% is not in use', st.name; END IF;
  NEW.vehicle_reg_no := nullif(upper(trim(NEW.vehicle_reg_no)), '');
  NEW.unit_serial_no := nullif(upper(trim(NEW.unit_serial_no)), '');
  IF st.needs_vehicle AND NEW.vehicle_reg_no IS NULL THEN RAISE EXCEPTION 'Enter the vehicle registration number'; END IF;
  IF st.needs_serial AND NEW.unit_serial_no IS NULL THEN RAISE EXCEPTION 'Enter the serial number of the unit'; END IF;
  -- Number per service type and year: VS-2026-0001, ES-2026-0001, ...
  yr := extract(year FROM timezone('utc', now()))::INTEGER;
  INSERT INTO vs_service_type_counters (service_type_id, year, last_no) VALUES (st.id, yr, 1)
  ON CONFLICT (service_type_id, year) DO UPDATE SET last_no = vs_service_type_counters.last_no + 1
  RETURNING last_no INTO n;
  NEW.job_card_no := st.code || '-' || yr || '-' || lpad(n::TEXT, greatest(4, length(n::TEXT)), '0');
  NEW.status := 'open';
  NEW.phase := st.phases[1];
  RETURN NEW;
END;
$$;

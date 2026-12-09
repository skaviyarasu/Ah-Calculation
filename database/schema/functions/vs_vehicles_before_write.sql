-- atlas:import vs_normalize_number.sql
-- atlas:import ../tables/vs_vehicles.sql

-- create "vs_vehicles_before_write" function
CREATE FUNCTION "vs_vehicles_before_write" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.reg_no := vs_normalize_number(NEW.reg_no);
  NEW.chassis_no := vs_normalize_number(NEW.chassis_no);
  NEW.make_model := nullif(trim(NEW.make_model), '');
  IF NEW.registration_type = 'registered' AND NEW.reg_no IS NULL THEN
    RAISE EXCEPTION 'Enter the registration number';
  END IF;
  IF NEW.registration_type = 'unregistered' THEN
    IF NEW.chassis_no IS NULL THEN RAISE EXCEPTION 'Enter the chassis number'; END IF;
    NEW.reg_no := NULL;
  END IF;
  IF NEW.reg_no IS NOT NULL AND EXISTS (SELECT 1 FROM vs_vehicles v WHERE v.reg_no = NEW.reg_no AND v.id <> NEW.id) THEN
    RAISE EXCEPTION 'A vehicle with registration number % already exists', NEW.reg_no;
  END IF;
  IF NEW.chassis_no IS NOT NULL AND EXISTS (SELECT 1 FROM vs_vehicles v WHERE v.chassis_no = NEW.chassis_no AND v.id <> NEW.id) THEN
    RAISE EXCEPTION 'A vehicle with chassis number % already exists', NEW.chassis_no;
  END IF;
  RETURN NEW;
END;
$$;

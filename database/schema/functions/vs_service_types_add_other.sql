-- atlas:import ../tables/vs_problem_types.sql
-- atlas:import ../tables/vs_service_types.sql

-- create "vs_service_types_add_other" function
CREATE FUNCTION "vs_service_types_add_other" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  -- KAN-113: every problem needs a type, so every service type has an "Other" type for problems that fit no other.
  INSERT INTO vs_problem_types (service_type_id, name, description)
  SELECT NEW.id, 'Other', 'A problem that fits no other type; describe it in the problem.'
  WHERE NOT EXISTS (SELECT 1 FROM vs_problem_types WHERE service_type_id = NEW.id AND lower(name) = 'other');
  RETURN NULL;
END;
$$;

-- atlas:import sp_is_sales_admin.sql

-- create "sp_orders_guard" function
CREATE FUNCTION "sp_orders_guard" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.lead_id, NEW.owner_id, NEW.list_value, NEW.kwh, NEW.is_repeat, NEW.created_by, NEW.created_at, NEW.warranty_id, NEW.warranty_name)
     IS DISTINCT FROM (OLD.lead_id, OLD.owner_id, OLD.list_value, OLD.kwh, OLD.is_repeat, OLD.created_by, OLD.created_at, OLD.warranty_id, OLD.warranty_name)
     OR (NEW.price_list_id IS DISTINCT FROM OLD.price_list_id AND NEW.price_list_id IS NOT NULL) THEN
    RAISE EXCEPTION 'The lead, salesperson, packs, kWh, warranty and price list of an order cannot be changed. Delete the order and place it again.' USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.validation, NEW.validation_note) IS DISTINCT FROM (OLD.validation, OLD.validation_note) THEN
    IF NOT sp_is_sales_admin() THEN
      RAISE EXCEPTION 'Only the admin validates an order value.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.validated_by := CASE WHEN NEW.validation = 'pending' THEN NULL ELSE auth.uid() END;
    NEW.validated_at := CASE WHEN NEW.validation = 'pending' THEN NULL ELSE timezone('utc'::text, now()) END;
  ELSIF NEW.value_excl_gst IS DISTINCT FROM OLD.value_excl_gst AND NOT sp_is_sales_admin() THEN
    -- a salesperson changed the value: the admin looks again
    NEW.validation := 'pending';
    NEW.validation_note := NULL;
    NEW.validated_by := NULL;
    NEW.validated_at := NULL;
  ELSE
    NEW.validated_by := OLD.validated_by;
    NEW.validated_at := OLD.validated_at;
  END IF;
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

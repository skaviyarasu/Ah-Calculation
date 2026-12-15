-- atlas:import ../tables/sp_price_history.sql

-- create "sp_dealer_prices_log" function
CREATE FUNCTION "sp_dealer_prices_log" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO sp_price_history (dealer_id, pack_id, old_price, new_price, changed_by)
    VALUES (NEW.dealer_id, NEW.pack_id, NULL, NEW.price, auth.uid());
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.price IS DISTINCT FROM OLD.price THEN
      INSERT INTO sp_price_history (dealer_id, pack_id, old_price, new_price, changed_by)
      VALUES (NEW.dealer_id, NEW.pack_id, OLD.price, NEW.price, auth.uid());
    END IF;
  ELSE
    INSERT INTO sp_price_history (dealer_id, pack_id, old_price, new_price, changed_by)
    VALUES (OLD.dealer_id, OLD.pack_id, OLD.price, NULL, auth.uid());
  END IF;
  RETURN NULL;
END;
$$;

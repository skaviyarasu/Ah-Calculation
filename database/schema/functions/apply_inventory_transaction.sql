-- atlas:import adjust_stock_level.sql

-- create "apply_inventory_transaction" function
CREATE FUNCTION "apply_inventory_transaction" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.transaction_type = 'in' THEN
    PERFORM adjust_stock_level(NEW.item_id, COALESCE(NEW.location_id, NEW.target_location_id), NEW.quantity);
  ELSIF NEW.transaction_type = 'out' THEN
    PERFORM adjust_stock_level(NEW.item_id, COALESCE(NEW.location_id, NEW.target_location_id), NEW.quantity * -1);
  ELSIF NEW.transaction_type = 'transfer' THEN
    PERFORM adjust_stock_level(NEW.item_id, NEW.location_id, NEW.quantity * -1);
    PERFORM adjust_stock_level(NEW.item_id, NEW.target_location_id, NEW.quantity);
  ELSIF NEW.transaction_type = 'adjustment' THEN
    PERFORM adjust_stock_level(NEW.item_id, COALESCE(NEW.location_id, NEW.target_location_id), NEW.quantity);
  END IF;

  RETURN NEW;
END;
$$;

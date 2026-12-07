-- create "update_inventory_items_updated_at" function
CREATE FUNCTION "update_inventory_items_updated_at" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

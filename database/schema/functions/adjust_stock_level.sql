-- atlas:import ../tables/inventory_items.sql
-- atlas:import ../tables/inventory_stock_levels.sql

-- create "adjust_stock_level" function
CREATE FUNCTION "adjust_stock_level" ("p_item" uuid, "p_location" uuid, "p_delta" numeric) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_item IS NULL OR p_location IS NULL OR p_delta = 0 THEN
    RETURN;
  END IF;

  INSERT INTO inventory_stock_levels (item_id, location_id, quantity, updated_at)
  VALUES (p_item, p_location, p_delta, timezone('utc', now()))
  ON CONFLICT (item_id, location_id)
  DO UPDATE SET
    quantity = inventory_stock_levels.quantity + EXCLUDED.quantity,
    updated_at = timezone('utc', now());

  UPDATE inventory_items
    SET current_stock = COALESCE((
      SELECT SUM(quantity)
      FROM inventory_stock_levels
      WHERE item_id = p_item
    ), 0),
    updated_at = timezone('utc', now())
  WHERE id = p_item;
END;
$$;

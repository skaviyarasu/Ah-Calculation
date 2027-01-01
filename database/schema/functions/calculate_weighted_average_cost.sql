-- atlas:import is_staff.sql
-- atlas:import ../tables/inventory_cost_layers.sql

-- create "calculate_weighted_average_cost" function
CREATE FUNCTION "calculate_weighted_average_cost" ("p_item_id" uuid) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_total_cost NUMERIC := 0;
  v_total_quantity INTEGER := 0;
  v_avg_cost NUMERIC := 0;
BEGIN
  IF NOT is_staff() THEN
    RAISE EXCEPTION 'Only staff can use this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Calculate from cost layers (remaining inventory)
  SELECT 
    COALESCE(SUM(remaining_quantity * unit_cost), 0),
    COALESCE(SUM(remaining_quantity), 0)
  INTO v_total_cost, v_total_quantity
  FROM inventory_cost_layers
  WHERE item_id = p_item_id AND remaining_quantity > 0;
  
  IF v_total_quantity > 0 THEN
    v_avg_cost := v_total_cost / v_total_quantity;
  END IF;
  
  RETURN v_avg_cost;
END;
$$;
-- set comment to function: "calculate_weighted_average_cost"
COMMENT ON FUNCTION "calculate_weighted_average_cost" IS 'Calculates weighted average cost for an item';

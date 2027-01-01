-- atlas:import is_staff.sql
-- atlas:import ../tables/inventory_cost_layers.sql

-- create "get_fifo_cogs" function
CREATE FUNCTION "get_fifo_cogs" ("p_item_id" uuid, "p_quantity" integer) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_total_cogs NUMERIC := 0;
  v_remaining_qty INTEGER := p_quantity;
  v_layer RECORD;
BEGIN
  IF NOT is_staff() THEN
    RAISE EXCEPTION 'Only staff can use this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Get cost layers ordered by purchase date (FIFO = oldest first)
  FOR v_layer IN
    SELECT * FROM inventory_cost_layers
    WHERE item_id = p_item_id 
      AND remaining_quantity > 0
    ORDER BY purchase_date ASC
  LOOP
    IF v_remaining_qty <= 0 THEN
      EXIT;
    END IF;
    
    IF v_layer.remaining_quantity >= v_remaining_qty THEN
      -- Use entire remaining quantity from this layer
      v_total_cogs := v_total_cogs + (v_remaining_qty * v_layer.unit_cost);
      v_remaining_qty := 0;
    ELSE
      -- Use all from this layer and continue
      v_total_cogs := v_total_cogs + (v_layer.remaining_quantity * v_layer.unit_cost);
      v_remaining_qty := v_remaining_qty - v_layer.remaining_quantity;
    END IF;
  END LOOP;
  
  RETURN v_total_cogs;
END;
$$;
-- set comment to function: "get_fifo_cogs"
COMMENT ON FUNCTION "get_fifo_cogs" IS 'Calculates COGS using FIFO method';

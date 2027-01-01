-- atlas:import is_staff.sql
-- atlas:import calculate_weighted_average_cost.sql
-- atlas:import ../tables/inventory_cost_layers.sql
-- atlas:import ../tables/inventory_items.sql

-- create "allocate_cost_layers_on_sale" function
CREATE FUNCTION "allocate_cost_layers_on_sale" ("p_item_id" uuid, "p_quantity" integer, "p_cost_method" text) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_cogs NUMERIC := 0;
  v_remaining_qty INTEGER := p_quantity;
  v_layer RECORD;
  v_order_by TEXT;
BEGIN
  IF NOT is_staff() THEN
    RAISE EXCEPTION 'Only staff can use this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Determine sort order based on cost method
  IF p_cost_method = 'fifo' THEN
    v_order_by := 'ASC';
  ELSIF p_cost_method = 'lifo' THEN
    v_order_by := 'DESC';
  ELSE
    -- Weighted average - use current average cost
    SELECT average_cost INTO v_cogs
    FROM inventory_items
    WHERE id = p_item_id;
    
    RETURN COALESCE(v_cogs * p_quantity, 0);
  END IF;
  
  -- Allocate from cost layers
  FOR v_layer IN
    EXECUTE format('
      SELECT * FROM inventory_cost_layers
      WHERE item_id = $1 AND remaining_quantity > 0
      ORDER BY purchase_date %s
      FOR UPDATE
    ', v_order_by)
    USING p_item_id
  LOOP
    IF v_remaining_qty <= 0 THEN
      EXIT;
    END IF;
    
    IF v_layer.remaining_quantity >= v_remaining_qty THEN
      -- Use entire remaining quantity from this layer
      v_cogs := v_cogs + (v_remaining_qty * v_layer.unit_cost);
      
      -- Update layer
      UPDATE inventory_cost_layers
      SET remaining_quantity = remaining_quantity - v_remaining_qty
      WHERE id = v_layer.id;
      
      v_remaining_qty := 0;
    ELSE
      -- Use all from this layer and continue
      v_cogs := v_cogs + (v_layer.remaining_quantity * v_layer.unit_cost);
      
      -- Update layer
      UPDATE inventory_cost_layers
      SET remaining_quantity = 0
      WHERE id = v_layer.id;
      
      v_remaining_qty := v_remaining_qty - v_layer.remaining_quantity;
    END IF;
  END LOOP;
  
  -- Update weighted average cost after sale
  UPDATE inventory_items
  SET average_cost = calculate_weighted_average_cost(p_item_id),
      total_cost_value = calculate_weighted_average_cost(p_item_id) * current_stock,
      updated_at = NOW()
  WHERE id = p_item_id;
  
  RETURN v_cogs;
END;
$$;

-- atlas:import calculate_weighted_average_cost.sql
-- atlas:import ../tables/inventory_cost_layers.sql
-- atlas:import ../tables/inventory_items.sql

-- create "update_cost_layers_on_purchase" function
CREATE FUNCTION "update_cost_layers_on_purchase" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  -- Only process 'in' transactions with unit_price
  IF NEW.transaction_type = 'in' AND NEW.unit_price IS NOT NULL AND NEW.unit_price > 0 THEN
    INSERT INTO inventory_cost_layers (
      item_id,
      purchase_transaction_id,
      quantity,
      unit_cost,
      remaining_quantity,
      purchase_date
    ) VALUES (
      NEW.item_id,
      NEW.id,
      NEW.quantity,
      NEW.unit_price,
      NEW.quantity,
      NEW.created_at
    );
    
    -- Update weighted average cost
    UPDATE inventory_items
    SET average_cost = calculate_weighted_average_cost(NEW.item_id),
        total_cost_value = calculate_weighted_average_cost(NEW.item_id) * current_stock,
        updated_at = NOW()
    WHERE id = NEW.item_id;
  END IF;
  
  RETURN NEW;
END;
$$;

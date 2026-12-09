-- atlas:import ../tables/estimate_items.sql
-- atlas:import ../tables/estimates.sql

-- create "update_estimate_totals" function
CREATE FUNCTION "update_estimate_totals" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE estimates
  SET 
    subtotal = COALESCE((
      SELECT SUM(quantity * unit_price * (1 - discount_percent / 100))
      FROM estimate_items
      WHERE estimate_id = COALESCE(NEW.estimate_id, OLD.estimate_id)
    ), 0),
    tax_amount = COALESCE((
      SELECT SUM(tax_amount)
      FROM estimate_items
      WHERE estimate_id = COALESCE(NEW.estimate_id, OLD.estimate_id)
    ), 0),
    total_amount = COALESCE((
      SELECT SUM(line_total)
      FROM estimate_items
      WHERE estimate_id = COALESCE(NEW.estimate_id, OLD.estimate_id)
    ), 0),
    updated_at = NOW()
  WHERE id = COALESCE(NEW.estimate_id, OLD.estimate_id);
  
  RETURN COALESCE(NEW, OLD);
END;
$$;

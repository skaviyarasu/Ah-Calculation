-- atlas:import ../tables/bill_items.sql
-- atlas:import ../tables/bills.sql

-- create "update_bill_totals" function
CREATE FUNCTION "update_bill_totals" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE bills
  SET 
    subtotal = COALESCE((
      SELECT SUM(quantity * unit_price * (1 - discount_percent / 100))
      FROM bill_items
      WHERE bill_id = COALESCE(NEW.bill_id, OLD.bill_id)
    ), 0),
    tax_amount = COALESCE((
      SELECT SUM(tax_amount)
      FROM bill_items
      WHERE bill_id = COALESCE(NEW.bill_id, OLD.bill_id)
    ), 0),
    total_amount = COALESCE((
      SELECT SUM(line_total)
      FROM bill_items
      WHERE bill_id = COALESCE(NEW.bill_id, OLD.bill_id)
    ), 0),
    updated_at = NOW()
  WHERE id = COALESCE(NEW.bill_id, OLD.bill_id);
  
  RETURN COALESCE(NEW, OLD);
END;
$$;

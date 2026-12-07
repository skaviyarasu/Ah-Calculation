-- atlas:import ../tables/invoice_items.sql
-- atlas:import ../tables/invoices.sql

-- create "update_invoice_totals" function
CREATE FUNCTION "update_invoice_totals" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE invoices
  SET 
    subtotal = COALESCE((
      SELECT SUM(quantity * unit_price * (1 - discount_percent / 100))
      FROM invoice_items
      WHERE invoice_id = COALESCE(NEW.invoice_id, OLD.invoice_id)
    ), 0),
    tax_amount = COALESCE((
      SELECT SUM(tax_amount)
      FROM invoice_items
      WHERE invoice_id = COALESCE(NEW.invoice_id, OLD.invoice_id)
    ), 0),
    total_amount = COALESCE((
      SELECT SUM(line_total)
      FROM invoice_items
      WHERE invoice_id = COALESCE(NEW.invoice_id, OLD.invoice_id)
    ), 0),
    updated_at = NOW()
  WHERE id = COALESCE(NEW.invoice_id, OLD.invoice_id);
  
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- atlas:import ../tables/invoice_payments.sql
-- atlas:import ../tables/invoices.sql

-- create "update_invoice_paid_amount" function
CREATE FUNCTION "update_invoice_paid_amount" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE invoices
  SET 
    paid_amount = COALESCE((
      SELECT SUM(payment_amount)
      FROM invoice_payments
      WHERE invoice_id = COALESCE(NEW.invoice_id, OLD.invoice_id)
    ), 0),
    status = CASE
      WHEN COALESCE((
        SELECT SUM(payment_amount)
        FROM invoice_payments
        WHERE invoice_id = COALESCE(NEW.invoice_id, OLD.invoice_id)
      ), 0) >= total_amount THEN 'paid'
      WHEN COALESCE((
        SELECT SUM(payment_amount)
        FROM invoice_payments
        WHERE invoice_id = COALESCE(NEW.invoice_id, OLD.invoice_id)
      ), 0) > 0 THEN 'partial'
      WHEN due_date < CURRENT_DATE AND status != 'paid' THEN 'overdue'
      ELSE status
    END,
    updated_at = NOW()
  WHERE id = COALESCE(NEW.invoice_id, OLD.invoice_id);
  
  RETURN COALESCE(NEW, OLD);
END;
$$;

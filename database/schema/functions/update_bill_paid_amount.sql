-- atlas:import ../tables/bill_payments.sql
-- atlas:import ../tables/bills.sql

-- create "update_bill_paid_amount" function
CREATE FUNCTION "update_bill_paid_amount" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE bills
  SET 
    paid_amount = COALESCE((
      SELECT SUM(payment_amount)
      FROM bill_payments
      WHERE bill_id = COALESCE(NEW.bill_id, OLD.bill_id)
    ), 0),
    status = CASE
      WHEN COALESCE((
        SELECT SUM(payment_amount)
        FROM bill_payments
        WHERE bill_id = COALESCE(NEW.bill_id, OLD.bill_id)
      ), 0) >= total_amount THEN 'paid'
      WHEN COALESCE((
        SELECT SUM(payment_amount)
        FROM bill_payments
        WHERE bill_id = COALESCE(NEW.bill_id, OLD.bill_id)
      ), 0) > 0 THEN 'partial'
      WHEN due_date < CURRENT_DATE AND status != 'paid' THEN 'overdue'
      ELSE status
    END,
    updated_at = NOW()
  WHERE id = COALESCE(NEW.bill_id, OLD.bill_id);
  
  RETURN COALESCE(NEW, OLD);
END;
$$;

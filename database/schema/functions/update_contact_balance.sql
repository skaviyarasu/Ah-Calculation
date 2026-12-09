-- atlas:import ../tables/bills.sql
-- atlas:import ../tables/contacts.sql
-- atlas:import ../tables/invoices.sql

-- create "update_contact_balance" function
CREATE FUNCTION "update_contact_balance" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'invoices' THEN
    UPDATE contacts
    SET current_balance = COALESCE(opening_balance, 0) + COALESCE((
      SELECT SUM(balance_amount)
      FROM invoices
      WHERE customer_id = NEW.customer_id
        AND status NOT IN ('cancelled', 'paid')
    ), 0),
    updated_at = NOW()
    WHERE id = NEW.customer_id;
  ELSIF TG_TABLE_NAME = 'bills' THEN
    UPDATE contacts
    SET current_balance = COALESCE(opening_balance, 0) - COALESCE((
      SELECT SUM(balance_amount)
      FROM bills
      WHERE vendor_id = NEW.vendor_id
        AND status NOT IN ('cancelled', 'paid')
    ), 0),
    updated_at = NOW()
    WHERE id = NEW.vendor_id;
  END IF;
  
  RETURN COALESCE(NEW, OLD);
END;
$$;

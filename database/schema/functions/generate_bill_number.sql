-- atlas:import ../tables/bills.sql

-- create "generate_bill_number" function
CREATE FUNCTION "generate_bill_number" () RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  today DATE := CURRENT_DATE;
  date_prefix TEXT;
  sequence_num INTEGER;
BEGIN
  date_prefix := TO_CHAR(today, 'YYYYMMDD');
  
  SELECT COALESCE(MAX(CAST(SUBSTRING(bill_number FROM LENGTH(date_prefix) + 2) AS INTEGER)), 0) + 1
  INTO sequence_num
  FROM bills
  WHERE bill_number LIKE date_prefix || '-%';
  
  RETURN 'BILL-' || date_prefix || '-' || LPAD(sequence_num::TEXT, 4, '0');
END;
$$;

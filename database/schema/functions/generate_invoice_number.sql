-- atlas:import ../tables/invoices.sql

-- create "generate_invoice_number" function
CREATE FUNCTION "generate_invoice_number" () RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  today DATE := CURRENT_DATE;
  date_prefix TEXT;
  sequence_num INTEGER;
BEGIN
  date_prefix := TO_CHAR(today, 'YYYYMMDD');
  
  -- Get next sequence number for today
  SELECT COALESCE(MAX(CAST(SUBSTRING(invoice_number FROM LENGTH(date_prefix) + 2) AS INTEGER)), 0) + 1
  INTO sequence_num
  FROM invoices
  WHERE invoice_number LIKE date_prefix || '-%';
  
  RETURN date_prefix || '-' || LPAD(sequence_num::TEXT, 4, '0');
END;
$$;

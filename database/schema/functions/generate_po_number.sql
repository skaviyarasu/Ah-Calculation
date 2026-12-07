-- atlas:import ../tables/purchase_orders.sql

-- create "generate_po_number" function
CREATE FUNCTION "generate_po_number" () RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  today DATE := CURRENT_DATE;
  date_prefix TEXT;
  sequence_num INTEGER;
BEGIN
  date_prefix := TO_CHAR(today, 'YYYYMMDD');
  
  SELECT COALESCE(MAX(CAST(SUBSTRING(po_number FROM LENGTH(date_prefix) + 2) AS INTEGER)), 0) + 1
  INTO sequence_num
  FROM purchase_orders
  WHERE po_number LIKE date_prefix || '-%';
  
  RETURN 'PO-' || date_prefix || '-' || LPAD(sequence_num::TEXT, 4, '0');
END;
$$;

-- atlas:import ../tables/inventory_items.sql

-- create "generate_inventory_serial_number" function
CREATE FUNCTION "generate_inventory_serial_number" () RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  today_prefix TEXT;
  sequence_num INTEGER;
  new_serial TEXT;
BEGIN
  -- Get today's date prefix (YYYYMMDD)
  today_prefix := TO_CHAR(NOW(), 'YYYYMMDD');
  
  -- Get the highest sequence number for today
  SELECT COALESCE(MAX(
    CAST(SUBSTRING(serial_number FROM LENGTH('INV-') + 9 FOR 4) AS INTEGER)
  ), 0) + 1
  INTO sequence_num
  FROM inventory_items
  WHERE serial_number LIKE 'INV-' || today_prefix || '-%';
  
  -- Generate new serial number
  new_serial := 'INV-' || today_prefix || '-' || LPAD(sequence_num::TEXT, 4, '0');
  
  RETURN new_serial;
END;
$$;

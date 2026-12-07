-- atlas:import ../tables/user_roles.sql

-- create "ensure_inventory_manager" function
CREATE FUNCTION "ensure_inventory_manager" () RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM user_roles
    WHERE user_id = auth.uid()
      AND role IN ('admin', 'creator')
  ) THEN
    RAISE EXCEPTION 'Insufficient privileges to manage inventory';
  END IF;
END;
$$;

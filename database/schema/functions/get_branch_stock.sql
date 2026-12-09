-- atlas:import ../tables/inventory_locations.sql
-- atlas:import ../tables/inventory_stock_levels.sql

-- create "get_branch_stock" function
CREATE FUNCTION "get_branch_stock" ("p_branch" uuid) RETURNS TABLE ("item_id" uuid, "location_id" uuid, "location_name" text, "branch_id" uuid, "quantity" numeric) LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  SELECT
    isl.item_id,
    isl.location_id,
    il.name,
    il.branch_id,
    isl.quantity
  FROM inventory_stock_levels isl
  JOIN inventory_locations il ON il.id = isl.location_id
  WHERE il.branch_id = p_branch;
END;
$$;

-- atlas:import ../tables/inventory_items.sql

-- create "get_low_stock_items" function
CREATE FUNCTION "get_low_stock_items" () RETURNS TABLE ("id" uuid, "item_code" text, "item_name" text, "current_stock" integer, "min_stock_level" integer, "category" text) LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  SELECT 
    ii.id,
    ii.item_code,
    ii.item_name,
    ii.current_stock,
    ii.min_stock_level,
    ii.category
  FROM inventory_items ii
  WHERE ii.status = 'active'
    AND ii.current_stock <= ii.min_stock_level
  ORDER BY (ii.current_stock::NUMERIC / NULLIF(ii.min_stock_level, 0)) ASC;
END;
$$;
-- set comment to function: "get_low_stock_items"
COMMENT ON FUNCTION "get_low_stock_items" IS 'Returns items that are at or below minimum stock level';

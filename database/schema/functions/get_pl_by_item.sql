-- atlas:import is_staff.sql
-- atlas:import ../tables/inventory_items.sql
-- atlas:import ../tables/sales_transactions.sql

-- create "get_pl_by_item" function
CREATE FUNCTION "get_pl_by_item" ("p_start_date" date, "p_end_date" date) RETURNS TABLE ("item_id" uuid, "item_code" text, "item_name" text, "total_revenue" numeric, "total_cogs" numeric, "total_gross_profit" numeric, "gross_profit_margin" numeric, "quantity_sold" integer, "avg_selling_price" numeric, "avg_cost" numeric) LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF NOT is_staff() THEN
    RAISE EXCEPTION 'Only staff can use this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT 
    ii.id as item_id,
    ii.item_code,
    ii.item_name,
    COALESCE(SUM(st.total_revenue), 0) as total_revenue,
    COALESCE(SUM(st.total_cogs), 0) as total_cogs,
    COALESCE(SUM(st.gross_profit), 0) as total_gross_profit,
    CASE 
      WHEN SUM(st.total_revenue) > 0 
      THEN (SUM(st.gross_profit) / SUM(st.total_revenue)) * 100
      ELSE 0
    END as gross_profit_margin,
    COALESCE(SUM(st.quantity), 0)::INTEGER as quantity_sold,
    CASE 
      WHEN SUM(st.quantity) > 0 
      THEN SUM(st.total_revenue) / SUM(st.quantity)
      ELSE 0
    END as avg_selling_price,
    CASE 
      WHEN SUM(st.quantity) > 0 
      THEN SUM(st.total_cogs) / SUM(st.quantity)
      ELSE 0
    END as avg_cost
  FROM inventory_items ii
  LEFT JOIN sales_transactions st ON ii.id = st.item_id
    AND st.transaction_date >= p_start_date
    AND st.transaction_date <= p_end_date
  GROUP BY ii.id, ii.item_code, ii.item_name
  HAVING SUM(st.total_revenue) > 0 OR SUM(st.total_cogs) > 0
  ORDER BY total_revenue DESC;
END;
$$;
-- set comment to function: "get_pl_by_item"
COMMENT ON FUNCTION "get_pl_by_item" IS 'Returns P&L breakdown by item for a date range';

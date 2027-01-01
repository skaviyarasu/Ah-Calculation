-- atlas:import is_staff.sql
-- atlas:import ../tables/sales_transactions.sql

-- create "get_periodic_pl_report" function
CREATE FUNCTION "get_periodic_pl_report" ("p_start_date" date, "p_end_date" date) RETURNS TABLE ("period_start" date, "period_end" date, "total_revenue" numeric, "total_cogs" numeric, "total_gross_profit" numeric, "gross_profit_margin" numeric, "transaction_count" bigint) LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF NOT is_staff() THEN
    RAISE EXCEPTION 'Only staff can use this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT 
    p_start_date,
    p_end_date,
    COALESCE(SUM(st.total_revenue), 0) as total_revenue,
    COALESCE(SUM(st.total_cogs), 0) as total_cogs,
    COALESCE(SUM(st.gross_profit), 0) as total_gross_profit,
    CASE 
      WHEN SUM(st.total_revenue) > 0 
      THEN (SUM(st.gross_profit) / SUM(st.total_revenue)) * 100
      ELSE 0
    END as gross_profit_margin,
    COUNT(*) as transaction_count
  FROM sales_transactions st
  WHERE st.transaction_date >= p_start_date
    AND st.transaction_date <= p_end_date;
END;
$$;
-- set comment to function: "get_periodic_pl_report"
COMMENT ON FUNCTION "get_periodic_pl_report" IS 'Returns periodic P&L report for a date range';

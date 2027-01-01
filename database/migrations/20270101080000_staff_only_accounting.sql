-- Accounting and inventory data for staff only. Until now bank accounts, invoices, bills, customers and stock could be
-- read without signing in, and changed by anyone with a login. Staff keep what they can do today.

CREATE FUNCTION "is_staff" () RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role <> 'dealer')
   AND NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role = 'dealer');
$$;
COMMENT ON FUNCTION "is_staff" IS 'Signed in, with at least one role, and not a dealer. Accounting and inventory data is for staff only.';
REVOKE ALL ON FUNCTION is_staff() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION is_staff() TO anon, authenticated, service_role;

-- On top of the rules each table has: not staff = no row.
CREATE POLICY "Staff only" ON "bank_accounts" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "bank_reconciliations" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "bank_transactions" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "bill_items" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "bill_payments" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "bills" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "contacts" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "estimate_items" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "estimates" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "goods_receipt_items" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "goods_receipts" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "inv_purchase_order_items" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "inv_purchase_orders" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "inventory_cost_layers" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "inventory_items" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "inventory_locations" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "inventory_stock_levels" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "inventory_suppliers" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "inventory_transactions" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "invoice_items" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "invoice_payments" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "invoices" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "sales_transactions" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "tax_categories" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY "Staff only" ON "tax_rates" AS RESTRICTIVE FOR ALL TO PUBLIC USING (is_staff()) WITH CHECK (is_staff());

-- These functions read past the table rules, so they check it themselves.

CREATE OR REPLACE FUNCTION "get_accounts_payable_summary" () RETURNS TABLE ("vendor_id" uuid, "vendor_name" text, "total_billed" numeric, "total_paid" numeric, "outstanding_amount" numeric, "overdue_amount" numeric, "bill_count" bigint) LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF NOT is_staff() THEN
    RAISE EXCEPTION 'Only staff can use this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT 
    c.id,
    COALESCE(c.company_name, c.contact_name) as vendor_name,
    COALESCE(SUM(b.total_amount), 0) as total_billed,
    COALESCE(SUM(b.paid_amount), 0) as total_paid,
    COALESCE(SUM(b.balance_amount), 0) as outstanding_amount,
    COALESCE(SUM(CASE WHEN b.due_date < CURRENT_DATE AND b.status != 'paid' THEN b.balance_amount ELSE 0 END), 0) as overdue_amount,
    COUNT(b.id) as bill_count
  FROM contacts c
  LEFT JOIN bills b ON c.id = b.vendor_id AND b.status != 'cancelled'
  WHERE c.contact_type = 'vendor' AND c.status = 'active'
  GROUP BY c.id, c.company_name, c.contact_name
  HAVING COALESCE(SUM(b.balance_amount), 0) > 0
  ORDER BY outstanding_amount DESC;
END;
$$;

CREATE OR REPLACE FUNCTION "get_accounts_receivable_summary" () RETURNS TABLE ("customer_id" uuid, "customer_name" text, "total_invoiced" numeric, "total_paid" numeric, "outstanding_amount" numeric, "overdue_amount" numeric, "invoice_count" bigint) LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF NOT is_staff() THEN
    RAISE EXCEPTION 'Only staff can use this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT 
    c.id,
    COALESCE(c.company_name, c.contact_name) as customer_name,
    COALESCE(SUM(i.total_amount), 0) as total_invoiced,
    COALESCE(SUM(i.paid_amount), 0) as total_paid,
    COALESCE(SUM(i.balance_amount), 0) as outstanding_amount,
    COALESCE(SUM(CASE WHEN i.due_date < CURRENT_DATE AND i.status != 'paid' THEN i.balance_amount ELSE 0 END), 0) as overdue_amount,
    COUNT(i.id) as invoice_count
  FROM contacts c
  LEFT JOIN invoices i ON c.id = i.customer_id AND i.status != 'cancelled'
  WHERE c.contact_type = 'customer' AND c.status = 'active'
  GROUP BY c.id, c.company_name, c.contact_name
  HAVING COALESCE(SUM(i.balance_amount), 0) > 0
  ORDER BY outstanding_amount DESC;
END;
$$;

CREATE OR REPLACE FUNCTION "get_branch_stock" ("p_branch" uuid) RETURNS TABLE ("item_id" uuid, "location_id" uuid, "location_name" text, "branch_id" uuid, "quantity" numeric) LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF NOT is_staff() THEN
    RAISE EXCEPTION 'Only staff can use this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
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

CREATE OR REPLACE FUNCTION "get_fifo_cogs" ("p_item_id" uuid, "p_quantity" integer) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_total_cogs NUMERIC := 0;
  v_remaining_qty INTEGER := p_quantity;
  v_layer RECORD;
BEGIN
  IF NOT is_staff() THEN
    RAISE EXCEPTION 'Only staff can use this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Get cost layers ordered by purchase date (FIFO = oldest first)
  FOR v_layer IN
    SELECT * FROM inventory_cost_layers
    WHERE item_id = p_item_id 
      AND remaining_quantity > 0
    ORDER BY purchase_date ASC
  LOOP
    IF v_remaining_qty <= 0 THEN
      EXIT;
    END IF;
    
    IF v_layer.remaining_quantity >= v_remaining_qty THEN
      -- Use entire remaining quantity from this layer
      v_total_cogs := v_total_cogs + (v_remaining_qty * v_layer.unit_cost);
      v_remaining_qty := 0;
    ELSE
      -- Use all from this layer and continue
      v_total_cogs := v_total_cogs + (v_layer.remaining_quantity * v_layer.unit_cost);
      v_remaining_qty := v_remaining_qty - v_layer.remaining_quantity;
    END IF;
  END LOOP;
  
  RETURN v_total_cogs;
END;
$$;

CREATE OR REPLACE FUNCTION "get_lifo_cogs" ("p_item_id" uuid, "p_quantity" integer) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_total_cogs NUMERIC := 0;
  v_remaining_qty INTEGER := p_quantity;
  v_layer RECORD;
BEGIN
  IF NOT is_staff() THEN
    RAISE EXCEPTION 'Only staff can use this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Get cost layers ordered by purchase date DESC (LIFO = newest first)
  FOR v_layer IN
    SELECT * FROM inventory_cost_layers
    WHERE item_id = p_item_id 
      AND remaining_quantity > 0
    ORDER BY purchase_date DESC
  LOOP
    IF v_remaining_qty <= 0 THEN
      EXIT;
    END IF;
    
    IF v_layer.remaining_quantity >= v_remaining_qty THEN
      -- Use entire remaining quantity from this layer
      v_total_cogs := v_total_cogs + (v_remaining_qty * v_layer.unit_cost);
      v_remaining_qty := 0;
    ELSE
      -- Use all from this layer and continue
      v_total_cogs := v_total_cogs + (v_layer.remaining_quantity * v_layer.unit_cost);
      v_remaining_qty := v_remaining_qty - v_layer.remaining_quantity;
    END IF;
  END LOOP;
  
  RETURN v_total_cogs;
END;
$$;

CREATE OR REPLACE FUNCTION "get_low_stock_items" () RETURNS TABLE ("id" uuid, "item_code" text, "item_name" text, "current_stock" integer, "min_stock_level" integer, "category" text) LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF NOT is_staff() THEN
    RAISE EXCEPTION 'Only staff can use this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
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

CREATE OR REPLACE FUNCTION "get_periodic_pl_report" ("p_start_date" date, "p_end_date" date) RETURNS TABLE ("period_start" date, "period_end" date, "total_revenue" numeric, "total_cogs" numeric, "total_gross_profit" numeric, "gross_profit_margin" numeric, "transaction_count" bigint) LANGUAGE plpgsql SECURITY DEFINER AS $$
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

CREATE OR REPLACE FUNCTION "get_pl_by_item" ("p_start_date" date, "p_end_date" date) RETURNS TABLE ("item_id" uuid, "item_code" text, "item_name" text, "total_revenue" numeric, "total_cogs" numeric, "total_gross_profit" numeric, "gross_profit_margin" numeric, "quantity_sold" integer, "avg_selling_price" numeric, "avg_cost" numeric) LANGUAGE plpgsql SECURITY DEFINER AS $$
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

CREATE OR REPLACE FUNCTION "calculate_weighted_average_cost" ("p_item_id" uuid) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_total_cost NUMERIC := 0;
  v_total_quantity INTEGER := 0;
  v_avg_cost NUMERIC := 0;
BEGIN
  IF NOT is_staff() THEN
    RAISE EXCEPTION 'Only staff can use this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Calculate from cost layers (remaining inventory)
  SELECT 
    COALESCE(SUM(remaining_quantity * unit_cost), 0),
    COALESCE(SUM(remaining_quantity), 0)
  INTO v_total_cost, v_total_quantity
  FROM inventory_cost_layers
  WHERE item_id = p_item_id AND remaining_quantity > 0;
  
  IF v_total_quantity > 0 THEN
    v_avg_cost := v_total_cost / v_total_quantity;
  END IF;
  
  RETURN v_avg_cost;
END;
$$;

CREATE OR REPLACE FUNCTION "allocate_cost_layers_on_sale" ("p_item_id" uuid, "p_quantity" integer, "p_cost_method" text) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_cogs NUMERIC := 0;
  v_remaining_qty INTEGER := p_quantity;
  v_layer RECORD;
  v_order_by TEXT;
BEGIN
  IF NOT is_staff() THEN
    RAISE EXCEPTION 'Only staff can use this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Determine sort order based on cost method
  IF p_cost_method = 'fifo' THEN
    v_order_by := 'ASC';
  ELSIF p_cost_method = 'lifo' THEN
    v_order_by := 'DESC';
  ELSE
    -- Weighted average - use current average cost
    SELECT average_cost INTO v_cogs
    FROM inventory_items
    WHERE id = p_item_id;
    
    RETURN COALESCE(v_cogs * p_quantity, 0);
  END IF;
  
  -- Allocate from cost layers
  FOR v_layer IN
    EXECUTE format('
      SELECT * FROM inventory_cost_layers
      WHERE item_id = $1 AND remaining_quantity > 0
      ORDER BY purchase_date %s
      FOR UPDATE
    ', v_order_by)
    USING p_item_id
  LOOP
    IF v_remaining_qty <= 0 THEN
      EXIT;
    END IF;
    
    IF v_layer.remaining_quantity >= v_remaining_qty THEN
      -- Use entire remaining quantity from this layer
      v_cogs := v_cogs + (v_remaining_qty * v_layer.unit_cost);
      
      -- Update layer
      UPDATE inventory_cost_layers
      SET remaining_quantity = remaining_quantity - v_remaining_qty
      WHERE id = v_layer.id;
      
      v_remaining_qty := 0;
    ELSE
      -- Use all from this layer and continue
      v_cogs := v_cogs + (v_layer.remaining_quantity * v_layer.unit_cost);
      
      -- Update layer
      UPDATE inventory_cost_layers
      SET remaining_quantity = 0
      WHERE id = v_layer.id;
      
      v_remaining_qty := v_remaining_qty - v_layer.remaining_quantity;
    END IF;
  END LOOP;
  
  -- Update weighted average cost after sale
  UPDATE inventory_items
  SET average_cost = calculate_weighted_average_cost(p_item_id),
      total_cost_value = calculate_weighted_average_cost(p_item_id) * current_stock,
      updated_at = NOW()
  WHERE id = p_item_id;
  
  RETURN v_cogs;
END;
$$;

REVOKE ALL ON FUNCTION get_accounts_payable_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION get_accounts_payable_summary() TO authenticated, service_role;
REVOKE ALL ON FUNCTION get_accounts_receivable_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION get_accounts_receivable_summary() TO authenticated, service_role;
REVOKE ALL ON FUNCTION get_branch_stock(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION get_branch_stock(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION get_fifo_cogs(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION get_fifo_cogs(uuid, integer) TO authenticated, service_role;
REVOKE ALL ON FUNCTION get_lifo_cogs(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION get_lifo_cogs(uuid, integer) TO authenticated, service_role;
REVOKE ALL ON FUNCTION get_low_stock_items() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION get_low_stock_items() TO authenticated, service_role;
REVOKE ALL ON FUNCTION get_periodic_pl_report(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION get_periodic_pl_report(date, date) TO authenticated, service_role;
REVOKE ALL ON FUNCTION get_pl_by_item(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION get_pl_by_item(date, date) TO authenticated, service_role;
REVOKE ALL ON FUNCTION calculate_weighted_average_cost(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION calculate_weighted_average_cost(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION allocate_cost_layers_on_sale(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION allocate_cost_layers_on_sale(uuid, integer, text) TO authenticated, service_role;

-- Two views read past the table rules and the app does not use them: closed.
REVOKE ALL ON branch_stock_snapshot, battery_optimization_summary FROM PUBLIC, anon, authenticated;

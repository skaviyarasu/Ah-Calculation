-- atlas:import is_staff.sql
-- atlas:import ../tables/contacts.sql
-- atlas:import ../tables/invoices.sql

-- create "get_accounts_receivable_summary" function
CREATE FUNCTION "get_accounts_receivable_summary" () RETURNS TABLE ("customer_id" uuid, "customer_name" text, "total_invoiced" numeric, "total_paid" numeric, "outstanding_amount" numeric, "overdue_amount" numeric, "invoice_count" bigint) LANGUAGE plpgsql SECURITY DEFINER AS $$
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

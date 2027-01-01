-- atlas:import is_staff.sql
-- atlas:import ../tables/bills.sql
-- atlas:import ../tables/contacts.sql

-- create "get_accounts_payable_summary" function
CREATE FUNCTION "get_accounts_payable_summary" () RETURNS TABLE ("vendor_id" uuid, "vendor_name" text, "total_billed" numeric, "total_paid" numeric, "outstanding_amount" numeric, "overdue_amount" numeric, "bill_count" bigint) LANGUAGE plpgsql SECURITY DEFINER AS $$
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

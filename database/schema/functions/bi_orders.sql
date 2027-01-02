-- atlas:import sm_can.sql
-- atlas:import ../tables/bi_order_prices.sql
-- atlas:import ../tables/bi_dispatches.sql
-- atlas:import ../tables/sm_units.sql

-- create "bi_orders" function
CREATE FUNCTION "bi_orders" () RETURNS TABLE ("block_id" uuid, "contact_id" uuid, "contact_name" text, "prices" jsonb, "warranty" jsonb, "dispatched" integer, "billed" integer, "invoices" text) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT b.id, b.contact_id, COALESCE(NULLIF(btrim(c.company_name), ''), c.contact_name),
       COALESCE((SELECT jsonb_object_agg(p.pack_model_id, p.unit_price) FROM bi_order_prices p WHERE p.block_id = b.id), '{}'),
       COALESCE((SELECT jsonb_object_agg(p.pack_model_id, jsonb_build_object('replacement', p.replacement_months, 'service', p.service_months)) FROM bi_order_prices p WHERE p.block_id = b.id), '{}'),
       (SELECT COALESCE(sum(l.quantity), 0)::integer FROM bi_dispatches d JOIN bi_dispatch_lines l ON l.dispatch_id = d.id WHERE d.block_id = b.id),
       (SELECT COALESCE(sum(l.quantity), 0)::integer FROM bi_dispatches d JOIN bi_dispatch_lines l ON l.dispatch_id = d.id WHERE d.block_id = b.id AND d.billed_at IS NOT NULL),
       (SELECT string_agg(DISTINCT d.invoice_no, ', ') FROM bi_dispatches d WHERE d.block_id = b.id)
  FROM sm_blocks b LEFT JOIN contacts c ON c.id = b.contact_id
 WHERE sm_can('lead') OR (sm_can('block') AND b.blocked_by = auth.uid());
$$;
-- set comment to function: "bi_orders"
COMMENT ON FUNCTION "bi_orders" IS 'Billing: customer, prices, warranty and what is billed of the supermarket orders, for their salesperson (own orders) and the sales admin.';

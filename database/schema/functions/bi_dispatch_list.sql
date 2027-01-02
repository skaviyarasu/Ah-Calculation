-- atlas:import bi_can.sql
-- atlas:import ../tables/bi_dispatch_lines.sql
-- atlas:import ../tables/sm_units.sql

-- create "bi_dispatch_list" function
CREATE FUNCTION "bi_dispatch_list" () RETURNS TABLE ("id" uuid, "number" text, "dispatched_at" timestamptz, "block_id" uuid, "order_number" text, "salesperson" text, "customer_name" text, "contact" jsonb, "lines" jsonb, "invoice_no" text, "invoice_date" date, "billed_at" timestamptz, "billed_by" text) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT d.id, d.number, d.dispatched_at, d.block_id, COALESCE(b.number, w.number),
       COALESCE(NULLIF(s.raw_user_meta_data->>'full_name', ''), s.email), d.customer_name,
       CASE WHEN c.id IS NOT NULL THEN jsonb_build_object('id', c.id, 'name', COALESCE(NULLIF(btrim(c.company_name), ''), c.contact_name), 'person', c.contact_name,
         'phone', COALESCE(NULLIF(c.phone, ''), c.mobile), 'gstin', c.gstin, 'address', concat_ws(', ', NULLIF(c.address_line1, ''), NULLIF(c.address_line2, '')), 'city', c.city, 'state', c.state, 'pin', c.postal_code) END,
       (SELECT jsonb_agg(jsonb_build_object('pack_model_id', l.pack_model_id, 'chemistry', p.chemistry, 'voltage_v', p.voltage_v, 'capacity_ah', p.capacity_ah,
                 'quantity', l.quantity, 'unit_price', l.unit_price, 'gst_pct', l.gst_pct, 'replacement_months', l.replacement_months, 'service_months', l.service_months,
                 'serials', (SELECT COALESCE(jsonb_agg(COALESCE(u.serial, u.number) ORDER BY u.number), '[]') FROM sm_units u WHERE u.dispatch_id = d.id AND u.pack_model_id = l.pack_model_id))
                 ORDER BY p.chemistry, p.voltage_v, p.capacity_ah)
          FROM bi_dispatch_lines l JOIN sp_packs p ON p.id = l.pack_model_id WHERE l.dispatch_id = d.id),
       d.invoice_no, d.invoice_date, d.billed_at, COALESCE(NULLIF(a.raw_user_meta_data->>'full_name', ''), a.email)
  FROM bi_dispatches d
  LEFT JOIN sm_blocks b ON b.id = d.block_id
  LEFT JOIN mf_work_orders w ON w.id = d.work_order_id
  LEFT JOIN contacts c ON c.id = d.contact_id
  LEFT JOIN auth.users s ON s.id = b.blocked_by
  LEFT JOIN auth.users a ON a.id = d.billed_by
 WHERE bi_can('view') AND (d.billed_at IS NULL OR d.billed_at > now() - interval '120 days');
$$;
-- set comment to function: "bi_dispatch_list"
COMMENT ON FUNCTION "bi_dispatch_list" IS 'Billing: every dispatch still to bill and those billed in the last 120 days, with customer, batteries, prices, warranty and serial numbers, for accounts and the sales admin.';

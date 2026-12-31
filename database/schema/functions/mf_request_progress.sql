-- atlas:import mf_can.sql
-- atlas:import sm_can.sql
-- atlas:import mt_short_text.sql
-- atlas:import ../tables/mf_request_lines.sql

-- create "mf_request_progress" function
CREATE FUNCTION "mf_request_progress" () RETURNS TABLE ("request_id" uuid, "asked_by" text, "short" boolean, "work_order" text, "promised_on" date, "made" bigint, "total" bigint, "order_cancelled" boolean) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT r.id, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email),
       CASE WHEN r.status = 'open' THEN mt_short_text((SELECT jsonb_agg(jsonb_build_object('pack_model_id', l.pack_model_id, 'quantity', l.quantity)) FROM mf_request_lines l WHERE l.request_id = r.id)) IS NOT NULL ELSE false END,
       w.number, w.promised_on,
       (SELECT count(*) FROM mf_packs p WHERE p.work_order_id = w.id AND p.status = 'done'),
       (SELECT count(*) FROM mf_packs p WHERE p.work_order_id = w.id AND p.status IN ('in_line', 'done')),
       COALESCE(b.status = 'released', false)
  FROM mf_requests r
  LEFT JOIN mf_work_orders w ON w.id = r.work_order_id
  LEFT JOIN sm_blocks b ON b.id = r.block_id
  LEFT JOIN auth.users u ON u.id = r.created_by
 WHERE (r.status = 'open' OR w.status = 'open' OR r.created_at > now() - interval '120 days')
   AND (mf_can('view_production') OR sm_can('lead') OR (sm_can('block') AND b.blocked_by = auth.uid()));
$$;
-- set comment to function: "mf_request_progress"
COMMENT ON FUNCTION "mf_request_progress" IS 'Work order requests the user may see (production and sales admin: all; a salesperson: of the own orders): who asked, waiting for material (short), work order number, promised date and batteries packed. order_cancelled = sales gave the order up.';

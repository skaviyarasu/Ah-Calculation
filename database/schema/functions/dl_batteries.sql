-- atlas:import dl_can.sql
-- atlas:import dl_dealer.sql
-- atlas:import ../tables/bi_dispatches.sql
-- atlas:import ../tables/contacts.sql
-- atlas:import ../tables/dl_entered.sql
-- atlas:import ../tables/dl_follow_ups.sql
-- atlas:import ../tables/dl_sales.sql
-- atlas:import ../tables/sm_units.sql
-- atlas:import ../tables/sp_packs.sql
-- atlas:import ../tables/sp_warranties.sql

-- create "dl_batteries" function
CREATE FUNCTION "dl_batteries" () RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
WITH me AS MATERIALIZED (SELECT dl_dealer() AS dealer, dl_can('manage') AS manage)
SELECT jsonb_build_object(
  'dealer', (SELECT COALESCE(NULLIF(btrim(c.company_name), ''), c.contact_name) FROM contacts c, me WHERE c.id = me.dealer),
  'terms', (SELECT w.terms FROM sp_warranties w, me WHERE w.is_default AND w.active AND (me.manage OR me.dealer IS NOT NULL)),
  'models', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'chemistry', p.chemistry, 'voltage_v', p.voltage_v, 'capacity_ah', p.capacity_ah, 'active', p.active, 'warranty_months', p.warranty_months)
                        ORDER BY p.chemistry, p.voltage_v, p.capacity_ah) FROM sp_packs p, me WHERE me.manage OR me.dealer IS NOT NULL), '[]'),
  'not_accepted', COALESCE((SELECT jsonb_agg(jsonb_build_object('serial', COALESCE(u.serial, u.number), 'reason', e.reject_reason) ORDER BY e.rejected_at DESC)
                              FROM dl_entered e JOIN sm_units u ON u.id = e.unit_id, me WHERE e.contact_id = me.dealer AND e.rejected_at > now() - interval '30 days'), '[]'),
  'batteries', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', u.id, 'serial', COALESCE(u.serial, u.number), 'chemistry', p.chemistry, 'voltage_v', p.voltage_v, 'capacity_ah', p.capacity_ah, 'warranty_months', p.warranty_months,
             'dealer_id', c.id, 'dealer_name', COALESCE(NULLIF(btrim(c.company_name), ''), c.contact_name),
             'received_on', CASE WHEN e.id IS NULL THEN (timezone('Asia/Kolkata', d.dispatched_at))::date END,
             'entered', CASE WHEN e.id IS NOT NULL THEN jsonb_build_object('id', e.id, 'on', (timezone('Asia/Kolkata', e.entered_at))::date, 'accepted', e.accepted_at IS NOT NULL) END,
             'sale', CASE WHEN s.id IS NOT NULL THEN jsonb_build_object('id', s.id, 'name', s.customer_name, 'phone', s.customer_phone, 'address', s.customer_address, 'vehicle', s.vehicle,
               'sold_on', s.sold_on, 'warranty_until', s.warranty_until, 'card_path', s.card_path, 'next_follow_up', s.next_follow_up,
               'contacts', COALESCE((SELECT jsonb_agg(jsonb_build_object('on', (timezone('Asia/Kolkata', f.recorded_at))::date, 'how', f.how, 'result', f.result, 'note', f.note) ORDER BY f.recorded_at DESC)
                                       FROM dl_follow_ups f WHERE f.sale_id = s.id), '[]')) END)
             ORDER BY COALESCE(d.dispatched_at, e.entered_at), u.number)
      FROM me, sm_units u
      LEFT JOIN bi_dispatches d ON d.id = u.dispatch_id
      LEFT JOIN dl_entered e ON e.unit_id = u.id AND e.rejected_at IS NULL
      JOIN sp_packs p ON p.id = u.pack_model_id
      LEFT JOIN dl_sales s ON s.unit_id = u.id AND s.cancelled_at IS NULL
      JOIN contacts c ON c.id = COALESCE(s.contact_id, e.contact_id, d.contact_id)
     WHERE u.status = 'dispatched' AND (me.manage OR c.id = me.dealer)), '[]'));
$$;
-- set comment to function: "dl_batteries"
COMMENT ON FUNCTION "dl_batteries" IS 'Dealers: {dealer, terms, models, not_accepted, batteries}: the batteries of the signed-in dealer (sales admin: of every dealer), dispatched to them or entered by them, with their sale, customer and follow-ups; the battery models with their warranty months, without prices.';

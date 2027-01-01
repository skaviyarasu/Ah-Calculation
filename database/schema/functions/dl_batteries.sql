-- atlas:import dl_can.sql
-- atlas:import dl_dealer.sql
-- atlas:import ../tables/bi_dispatches.sql
-- atlas:import ../tables/contacts.sql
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
  'warranty', (SELECT jsonb_build_object('name', w.name, 'months', w.months, 'terms', w.terms) FROM sp_warranties w, me WHERE w.is_default AND w.active AND (me.manage OR me.dealer IS NOT NULL)),
  'batteries', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', u.id, 'serial', COALESCE(u.serial, u.number), 'chemistry', p.chemistry, 'voltage_v', p.voltage_v, 'capacity_ah', p.capacity_ah,
             'dealer_id', c.id, 'dealer_name', COALESCE(NULLIF(btrim(c.company_name), ''), c.contact_name), 'received_on', (timezone('Asia/Kolkata', d.dispatched_at))::date,
             'sale', CASE WHEN s.id IS NOT NULL THEN jsonb_build_object('id', s.id, 'name', s.customer_name, 'phone', s.customer_phone, 'address', s.customer_address, 'vehicle', s.vehicle,
               'sold_on', s.sold_on, 'warranty_until', s.warranty_until, 'card_path', s.card_path, 'next_follow_up', s.next_follow_up,
               'contacts', COALESCE((SELECT jsonb_agg(jsonb_build_object('on', (timezone('Asia/Kolkata', f.recorded_at))::date, 'how', f.how, 'result', f.result, 'note', f.note) ORDER BY f.recorded_at DESC)
                                       FROM dl_follow_ups f WHERE f.sale_id = s.id), '[]')) END)
             ORDER BY d.dispatched_at, u.number)
      FROM me, sm_units u
      JOIN bi_dispatches d ON d.id = u.dispatch_id
      JOIN sp_packs p ON p.id = u.pack_model_id
      LEFT JOIN dl_sales s ON s.unit_id = u.id AND s.cancelled_at IS NULL
      JOIN contacts c ON c.id = COALESCE(s.contact_id, d.contact_id)
     WHERE u.status = 'dispatched' AND (me.manage OR c.id = me.dealer)), '[]'));
$$;
-- set comment to function: "dl_batteries"
COMMENT ON FUNCTION "dl_batteries" IS 'Dealers: {dealer, warranty, batteries}: the batteries dispatched to the signed-in dealer (sales admin: to every dealer) with their sale, customer and follow-ups.';

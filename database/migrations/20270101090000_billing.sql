-- Billing (supermarket phase 3): the salesperson sets customer, price and warranty on the order; every dispatch becomes one
-- entry to bill; accounts makes the invoice in Busy and fills in its number. Batteries that left before this
-- migration are not listed: they were billed the old way.

CREATE TABLE "bi_order_prices" (
  "block_id" uuid NOT NULL,
  "pack_model_id" uuid NOT NULL,
  "unit_price" numeric(12,2) NOT NULL,
  "replacement_months" integer NOT NULL,
  "service_months" integer NOT NULL,
  "set_by" uuid NULL DEFAULT auth.uid(),
  "set_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("block_id", "pack_model_id"),
  CONSTRAINT "bi_order_prices_block_id_fkey" FOREIGN KEY ("block_id") REFERENCES "sm_blocks" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "bi_order_prices_pack_model_id_fkey" FOREIGN KEY ("pack_model_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "bi_order_prices_set_by_fkey" FOREIGN KEY ("set_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "bi_order_prices_unit_price_check" CHECK (unit_price > (0)::numeric),
  CONSTRAINT "bi_order_prices_warranty_check" CHECK ((replacement_months >= 0) AND (service_months >= 0) AND ((replacement_months + service_months) >= 1) AND ((replacement_months + service_months) <= 240))
);
COMMENT ON TABLE "bi_order_prices" IS 'Billing: price of one battery before GST and its warranty (months of replacement, then months of service, from the day of sale to the user) that the salesperson agreed for a supermarket order. Not readable by production; read and written only by the bi_ functions.';
ALTER TABLE "bi_order_prices" ENABLE ROW LEVEL SECURITY;

CREATE TABLE "bi_dispatches" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "number" text NOT NULL,
  "block_id" uuid NULL,
  "work_order_id" uuid NULL,
  "customer_name" text NOT NULL,
  "contact_id" uuid NULL,
  "dispatched_at" timestamptz NOT NULL DEFAULT now(),
  "dispatched_by" uuid NULL DEFAULT auth.uid(),
  "invoice_no" text NULL,
  "invoice_date" date NULL,
  "billed_at" timestamptz NULL,
  "billed_by" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "bi_dispatches_number_key" UNIQUE ("number"),
  CONSTRAINT "bi_dispatches_block_id_fkey" FOREIGN KEY ("block_id") REFERENCES "sm_blocks" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "bi_dispatches_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "mf_work_orders" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "bi_dispatches_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "bi_dispatches_dispatched_by_fkey" FOREIGN KEY ("dispatched_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "bi_dispatches_billed_by_fkey" FOREIGN KEY ("billed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "bi_dispatches_source_check" CHECK ((block_id IS NULL) <> (work_order_id IS NULL)),
  CONSTRAINT "bi_dispatches_invoice_no_check" CHECK ((length(btrim(invoice_no)) >= 1) AND (length(invoice_no) <= 40)),
  CONSTRAINT "bi_dispatches_billed_check" CHECK (((invoice_no IS NULL) = (invoice_date IS NULL)) AND ((invoice_no IS NULL) = (billed_at IS NULL)))
);
CREATE INDEX "bi_dispatches_block_id_idx" ON "bi_dispatches" ("block_id");
CREATE INDEX "bi_dispatches_to_bill_idx" ON "bi_dispatches" ("dispatched_at") WHERE (billed_at IS NULL);
COMMENT ON TABLE "bi_dispatches" IS 'Billing: batteries that left together for one customer, from a supermarket order (block_id) or a customer work order (work_order_id). Number DS-YYYY-NNNN. To bill until the number and date of the invoice made in Busy are filled in. Read and written only by functions.';
ALTER TABLE "bi_dispatches" ENABLE ROW LEVEL SECURITY;

CREATE TABLE "bi_dispatch_lines" (
  "dispatch_id" uuid NOT NULL,
  "pack_model_id" uuid NOT NULL,
  "quantity" integer NOT NULL,
  "unit_price" numeric(12,2) NULL,
  "replacement_months" integer NULL,
  "service_months" integer NULL,
  "gst_pct" numeric(5,2) NOT NULL,
  PRIMARY KEY ("dispatch_id", "pack_model_id"),
  CONSTRAINT "bi_dispatch_lines_dispatch_id_fkey" FOREIGN KEY ("dispatch_id") REFERENCES "bi_dispatches" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "bi_dispatch_lines_pack_model_id_fkey" FOREIGN KEY ("pack_model_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "bi_dispatch_lines_quantity_check" CHECK (quantity >= 1),
  CONSTRAINT "bi_dispatch_lines_unit_price_check" CHECK (unit_price > (0)::numeric),
  CONSTRAINT "bi_dispatch_lines_warranty_check" CHECK ((replacement_months >= 0) AND (service_months >= 0) AND ((replacement_months + service_months) >= 1) AND ((replacement_months + service_months) <= 240)),
  CONSTRAINT "bi_dispatch_lines_terms_check" CHECK (((unit_price IS NULL) = (replacement_months IS NULL)) AND ((unit_price IS NULL) = (service_months IS NULL))),
  CONSTRAINT "bi_dispatch_lines_gst_pct_check" CHECK ((gst_pct >= (0)::numeric) AND (gst_pct <= (100)::numeric))
);
COMMENT ON TABLE "bi_dispatch_lines" IS 'Billing: batteries of a dispatch per model, with the price of one before GST and its warranty (null = not set yet) and the GST % of the chemistry when they left. Fixed once billed. Read and written only by functions.';
ALTER TABLE "bi_dispatch_lines" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "sm_blocks" ADD COLUMN "contact_id" uuid NULL,
  ADD CONSTRAINT "sm_blocks_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
ALTER TABLE "sm_units" ADD COLUMN "dispatch_id" uuid NULL,
  ADD CONSTRAINT "sm_units_dispatch_id_fkey" FOREIGN KEY ("dispatch_id") REFERENCES "bi_dispatches" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
CREATE INDEX "sm_units_dispatch_id_idx" ON "sm_units" ("dispatch_id");

-- The customer list could be read without signing in; now it holds dealers' GSTIN and phone: signed-in users only.
DROP POLICY "Users can view contacts" ON "contacts";
CREATE POLICY "Users can view contacts" ON "contacts" AS PERMISSIVE FOR SELECT TO PUBLIC USING (auth.role() = 'authenticated'::text);

CREATE FUNCTION "bi_can" ("p_what" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT CASE p_what
  WHEN 'bill' THEN is_current_user_admin() OR current_user_has_any_permission('bill_dispatches', 'invoices')
  WHEN 'price' THEN sm_can('lead')
  WHEN 'view' THEN sm_can('lead') OR is_current_user_admin() OR current_user_has_any_permission('bill_dispatches', 'invoices')
  ELSE false END;
$$;
COMMENT ON FUNCTION "bi_can" IS 'Billing rights: bill (accounts: fill in the Busy invoice), price (sales admin: any order), view (either). The salesperson sets the price of the own orders.';

CREATE FUNCTION "bi_check_terms" ("p_contact" uuid, "p_prices" jsonb, "p_warranty" jsonb, "p_models" uuid[]) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM contacts WHERE id = p_contact AND contact_type = 'customer') THEN
    RAISE EXCEPTION 'Choose the dealer or customer from the list.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_prices IS NULL OR jsonb_typeof(p_prices) <> 'object'
     OR EXISTS (SELECT 1 FROM unnest(p_models) m WHERE COALESCE(p_prices->>(m::text), '') !~ '^[0-9]{1,8}(\.[0-9]{1,2})?$' OR (p_prices->>(m::text))::numeric <= 0) THEN
    RAISE EXCEPTION 'Type the price of each battery before GST.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_warranty IS NULL OR jsonb_typeof(p_warranty) <> 'object'
     OR EXISTS (SELECT 1 FROM unnest(p_models) m WHERE COALESCE(p_warranty->(m::text)->>'replacement', '') !~ '^[0-9]{1,3}$' OR COALESCE(p_warranty->(m::text)->>'service', '') !~ '^[0-9]{1,3}$'
                   OR (p_warranty->(m::text)->>'replacement')::integer + (p_warranty->(m::text)->>'service')::integer NOT BETWEEN 1 AND 240) THEN
    RAISE EXCEPTION 'Type the warranty of each battery in months: replacement, then service (1 to 240 in all).' USING ERRCODE = 'check_violation';
  END IF;
END;
$$;
COMMENT ON FUNCTION "bi_check_terms" IS 'Billing, internal: a saved customer and for every model a price above 0 ({pack_model_id: price}) and a warranty ({pack_model_id: {replacement, service}}, months). Not callable by users.';

CREATE FUNCTION "bi_set_order_terms" ("p_block" uuid, "p_contact" uuid, "p_prices" jsonb, "p_warranty" jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_block sm_blocks%ROWTYPE;
BEGIN
  -- one at a time with dispatch and billing
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  SELECT * INTO v_block FROM sm_blocks WHERE id = p_block;
  IF NOT FOUND OR NOT (sm_can('lead') OR (sm_can('block') AND v_block.blocked_by = auth.uid())) THEN
    RAISE EXCEPTION 'Order not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_block.status NOT IN ('blocked', 'confirmed') AND NOT EXISTS (SELECT 1 FROM bi_dispatches WHERE block_id = p_block AND billed_at IS NULL) THEN
    RAISE EXCEPTION 'This order has ended and nothing of it is waiting for a bill.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM bi_check_terms(p_contact, p_prices, p_warranty, ARRAY(SELECT pack_model_id FROM sm_block_lines WHERE block_id = p_block));
  UPDATE sm_blocks SET contact_id = p_contact WHERE id = p_block;
  INSERT INTO bi_order_prices (block_id, pack_model_id, unit_price, replacement_months, service_months)
  SELECT p_block, l.pack_model_id, (p_prices->>(l.pack_model_id::text))::numeric, (p_warranty->(l.pack_model_id::text)->>'replacement')::integer, (p_warranty->(l.pack_model_id::text)->>'service')::integer FROM sm_block_lines l WHERE l.block_id = p_block
  ON CONFLICT (block_id, pack_model_id) DO UPDATE SET unit_price = EXCLUDED.unit_price, replacement_months = EXCLUDED.replacement_months, service_months = EXCLUDED.service_months, set_by = auth.uid(), set_at = now();
  UPDATE bi_dispatches SET contact_id = p_contact WHERE block_id = p_block AND billed_at IS NULL;
  UPDATE bi_dispatch_lines l SET unit_price = p.unit_price, replacement_months = p.replacement_months, service_months = p.service_months
    FROM bi_dispatches d, bi_order_prices p
   WHERE d.id = l.dispatch_id AND d.block_id = p_block AND d.billed_at IS NULL AND p.block_id = p_block AND p.pack_model_id = l.pack_model_id;
END;
$$;
COMMENT ON FUNCTION "bi_set_order_terms" IS 'Billing: the salesperson (or sales admin) sets the customer and the price of one battery before GST for each model of an order, {pack_model_id: price}, and its warranty, {pack_model_id: {replacement, service}} in months. Also changes what has left but is not billed yet; billed dispatches stay as they are.';

CREATE FUNCTION "bi_set_dispatch_terms" ("p_dispatch" uuid, "p_contact" uuid, "p_prices" jsonb, "p_warranty" jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_row bi_dispatches%ROWTYPE;
BEGIN
  IF NOT bi_can('price') THEN
    RAISE EXCEPTION 'Only the sales admin sets this price.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  SELECT * INTO v_row FROM bi_dispatches WHERE id = p_dispatch;
  IF NOT FOUND OR v_row.work_order_id IS NULL THEN
    RAISE EXCEPTION 'Dispatch not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_row.billed_at IS NOT NULL THEN
    RAISE EXCEPTION 'This dispatch is already billed.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM bi_check_terms(p_contact, p_prices, p_warranty, ARRAY(SELECT pack_model_id FROM bi_dispatch_lines WHERE dispatch_id = p_dispatch));
  UPDATE bi_dispatches SET contact_id = p_contact WHERE id = p_dispatch;
  UPDATE bi_dispatch_lines SET unit_price = (p_prices->>(pack_model_id::text))::numeric,
         replacement_months = (p_warranty->(pack_model_id::text)->>'replacement')::integer, service_months = (p_warranty->(pack_model_id::text)->>'service')::integer WHERE dispatch_id = p_dispatch;
END;
$$;
COMMENT ON FUNCTION "bi_set_dispatch_terms" IS 'Billing, sales admin: customer, prices and warranty of a dispatch of a customer work order, which has no salesperson.';

CREATE FUNCTION "bi_mark_billed" ("p_dispatch" uuid, "p_invoice" text, "p_date" date) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT bi_can('bill') THEN
    RAISE EXCEPTION 'Only accounts fills in the invoice.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_invoice IS NULL OR length(btrim(p_invoice)) NOT BETWEEN 1 AND 40 THEN
    RAISE EXCEPTION 'Type the invoice number from Busy.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_date IS NULL OR p_date > (timezone('Asia/Kolkata', now()))::date THEN
    RAISE EXCEPTION 'Choose the invoice date (not in the future).' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  IF EXISTS (SELECT 1 FROM bi_dispatch_lines WHERE dispatch_id = p_dispatch AND unit_price IS NULL) THEN
    RAISE EXCEPTION 'The price is missing. Ask the salesperson to add it first.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE bi_dispatches SET invoice_no = btrim(p_invoice), invoice_date = p_date, billed_at = now(), billed_by = auth.uid() WHERE id = p_dispatch;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dispatch not found.' USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;
COMMENT ON FUNCTION "bi_mark_billed" IS 'Billing, accounts: number and date of the invoice made in Busy; again to correct them. One invoice may cover several dispatches.';

CREATE FUNCTION "bi_save_customer" ("p_id" uuid, "p_customer" jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_name text := NULLIF(btrim(p_customer->>'name'), '');
  v_person text := NULLIF(btrim(p_customer->>'person'), '');
  v_phone text := NULLIF(regexp_replace(COALESCE(p_customer->>'phone', ''), '[\s-]', '', 'g'), '');
  v_gstin text := NULLIF(upper(regexp_replace(COALESCE(p_customer->>'gstin', ''), '\s', '', 'g')), '');
  v_address text := NULLIF(btrim(p_customer->>'address'), '');
  v_city text := NULLIF(btrim(p_customer->>'city'), '');
  v_state text := NULLIF(btrim(p_customer->>'state'), '');
  v_pin text := NULLIF(btrim(p_customer->>'pin'), '');
  v_same text;
  v_id uuid;
BEGIN
  IF NOT (bi_can('view') OR (p_id IS NULL AND sm_can('block'))) THEN
    RAISE EXCEPTION 'Only accounts or the sales admin changes a customer.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_name IS NULL OR length(v_name) > 120 THEN
    RAISE EXCEPTION 'Type the dealer or customer name.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_phone !~ '^\+?[0-9]{7,15}$' THEN
    RAISE EXCEPTION 'Check the phone number.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_gstin !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$' THEN
    RAISE EXCEPTION 'Check the GSTIN: 15 letters and numbers, as on the GST certificate.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_pin !~ '^[1-9][0-9]{5}$' THEN
    RAISE EXCEPTION 'Check the PIN code: 6 numbers.' USING ERRCODE = 'check_violation';
  END IF;
  IF length(v_person) > 120 OR length(v_address) > 300 OR length(v_city) > 80 OR length(v_state) > 80 THEN
    RAISE EXCEPTION 'One of the lines is too long.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('bi_customer'));
  SELECT COALESCE(NULLIF(btrim(company_name), ''), contact_name) INTO v_same FROM contacts
   WHERE contact_type = 'customer' AND id IS DISTINCT FROM p_id AND status IS DISTINCT FROM 'archived'
     AND (upper(btrim(gstin)) = v_gstin OR lower(COALESCE(NULLIF(btrim(company_name), ''), contact_name)) = lower(v_name)) LIMIT 1;
  IF v_same IS NOT NULL THEN
    RAISE EXCEPTION '% is already in the customer list. Choose it there.', v_same USING ERRCODE = 'check_violation';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO contacts (contact_type, company_name, contact_name, phone, gstin, address_line1, city, state, postal_code, created_by)
    VALUES ('customer', v_name, COALESCE(v_person, v_name), v_phone, v_gstin, v_address, v_city, v_state, v_pin, auth.uid()) RETURNING id INTO v_id;
  ELSE
    UPDATE contacts SET company_name = v_name, contact_name = COALESCE(v_person, contact_name), phone = v_phone, gstin = v_gstin,
           address_line1 = v_address, city = v_city, state = v_state, postal_code = v_pin, updated_at = now()
     WHERE id = p_id AND contact_type = 'customer' RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'Customer not found.' USING ERRCODE = 'no_data_found';
    END IF;
  END IF;
  RETURN v_id;
END;
$$;
COMMENT ON FUNCTION "bi_save_customer" IS 'Billing: a dealer or customer in the customer list (contacts): {name, person, phone, gstin, address, city, state, pin}. Sales adds one (p_id null); accounts and the sales admin also correct one. The same name or GSTIN is refused.';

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
COMMENT ON FUNCTION "bi_orders" IS 'Billing: customer, prices, warranty and what is billed of the supermarket orders, for their salesperson (own orders) and the sales admin.';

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
COMMENT ON FUNCTION "bi_dispatch_list" IS 'Billing: every dispatch still to bill and those billed in the last 120 days, with customer, batteries, prices, warranty and serial numbers, for accounts and the sales admin.';

CREATE OR REPLACE FUNCTION "sm_dispatch" ("p_units" uuid[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_n integer;
  v_year text := to_char(timezone('Asia/Kolkata', now()), 'YYYY');
  v_from record;
  v_id uuid;
BEGIN
  IF NOT sm_can('manage') THEN
    RAISE EXCEPTION 'Only the production planner or production admin marks batteries dispatched.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM sm_end_expired();
  UPDATE sm_units u SET status = 'dispatched', ended_at = now(), ended_by = auth.uid()
   WHERE u.id = ANY (p_units) AND u.status = 'in_stock' AND u.stage = 'finished'
     AND (u.reserved OR EXISTS (SELECT 1 FROM sm_blocks b WHERE b.id = u.block_id AND b.status = 'confirmed'));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 OR v_n <> (SELECT count(DISTINCT x) FROM unnest(p_units) x) THEN
    RAISE EXCEPTION 'Only packed batteries of a confirmed order or a customer work order can be dispatched.' USING ERRCODE = 'check_violation';
  END IF;
  -- one dispatch to bill per order or customer work order
  FOR v_from IN SELECT DISTINCT u.block_id, CASE WHEN u.block_id IS NULL THEN p.work_order_id END AS work_order_id
                  FROM sm_units u LEFT JOIN mf_packs p ON p.id = u.mf_pack_id WHERE u.id = ANY (p_units) LOOP
    SELECT COALESCE(max(substring(number FROM 9)::integer), 0) + 1 INTO v_n FROM bi_dispatches WHERE number LIKE 'DS-' || v_year || '-%';
    INSERT INTO bi_dispatches (number, block_id, work_order_id, customer_name, contact_id)
    SELECT 'DS-' || v_year || '-' || lpad(v_n::text, GREATEST(4, length(v_n::text)), '0'), v_from.block_id, v_from.work_order_id,
           COALESCE((SELECT customer_name FROM sm_blocks WHERE id = v_from.block_id), (SELECT customer_name FROM mf_work_orders WHERE id = v_from.work_order_id)),
           (SELECT contact_id FROM sm_blocks WHERE id = v_from.block_id)
    RETURNING id INTO v_id;
    UPDATE sm_units u SET dispatch_id = v_id
     WHERE u.id = ANY (p_units) AND u.block_id IS NOT DISTINCT FROM v_from.block_id
       AND (v_from.block_id IS NOT NULL OR u.mf_pack_id IN (SELECT id FROM mf_packs WHERE work_order_id = v_from.work_order_id));
    INSERT INTO bi_dispatch_lines (dispatch_id, pack_model_id, quantity, unit_price, replacement_months, service_months, gst_pct)
    SELECT v_id, u.pack_model_id, count(*), (SELECT unit_price FROM bi_order_prices WHERE block_id = v_from.block_id AND pack_model_id = u.pack_model_id),
           (SELECT replacement_months FROM bi_order_prices WHERE block_id = v_from.block_id AND pack_model_id = u.pack_model_id),
           (SELECT service_months FROM bi_order_prices WHERE block_id = v_from.block_id AND pack_model_id = u.pack_model_id),
           COALESCE((SELECT r.gst_pct FROM sp_rates r JOIN sp_packs s ON s.chemistry = r.chemistry WHERE s.id = u.pack_model_id), 18)
      FROM sm_units u WHERE u.dispatch_id = v_id GROUP BY u.pack_model_id;
  END LOOP;
  PERFORM sm_close_order(b.block_id) FROM (SELECT DISTINCT block_id FROM sm_units WHERE id = ANY (p_units) AND block_id IS NOT NULL) b;
END;
$$;
COMMENT ON FUNCTION "sm_dispatch" IS 'Supermarket, production planner or admin: packed batteries of a confirmed order (or made for a customer work order) left the store. The order is dispatched when its last battery has left and none is still to be made. Each order or work order gets a dispatch to bill (bi_dispatches).';

-- Signed-in users only (Atlas does not track GRANT / REVOKE here); each function checks the right inside.
REVOKE ALL ON FUNCTION bi_can(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION bi_can(text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION bi_check_terms(uuid, jsonb, jsonb, uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION bi_set_order_terms(uuid, uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION bi_set_order_terms(uuid, uuid, jsonb, jsonb) TO authenticated, service_role;
REVOKE ALL ON FUNCTION bi_set_dispatch_terms(uuid, uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION bi_set_dispatch_terms(uuid, uuid, jsonb, jsonb) TO authenticated, service_role;
REVOKE ALL ON FUNCTION bi_mark_billed(uuid, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION bi_mark_billed(uuid, text, date) TO authenticated, service_role;
REVOKE ALL ON FUNCTION bi_save_customer(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION bi_save_customer(uuid, jsonb) TO authenticated, service_role;
REVOKE ALL ON FUNCTION bi_orders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION bi_orders() TO authenticated, service_role;
REVOKE ALL ON FUNCTION bi_dispatch_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION bi_dispatch_list() TO authenticated, service_role;

-- The Accountant role does the billing; other roles can get it in Admin Studio (Invoices: Bill dispatches).
INSERT INTO role_permissions (role, permission, resource, description)
SELECT 'accountant', 'bill_dispatches', 'invoices', 'See dispatched batteries still to bill and fill in the Busy invoice number.'
 WHERE EXISTS (SELECT 1 FROM role_catalog WHERE role = 'accountant')
   AND NOT EXISTS (SELECT 1 FROM role_permissions WHERE role = 'accountant' AND permission = 'bill_dispatches' AND resource = 'invoices');

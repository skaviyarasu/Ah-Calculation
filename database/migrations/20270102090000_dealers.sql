-- Dealers (supermarket phase 4): a dealer signs in, sees the batteries dispatched to them, registers the sale of each to
-- a customer with a photo of the signed warranty card, and follows up with the customer every 3 months.
-- A dealer sees only their own batteries and customers. Batteries dispatched before billing (20270101090000) have no
-- saved dealer: the dealer enters their serial numbers and the sales admin checks them. The warranty months are set per battery.

ALTER TABLE "sp_packs" ADD COLUMN "warranty_months" integer NULL,
  ADD CONSTRAINT "sp_packs_warranty_months_check" CHECK ((warranty_months >= 1) AND (warranty_months <= 240));
COMMENT ON COLUMN "sp_packs"."warranty_months" IS 'Warranty of this battery in months from the day a dealer sells it (null = not set, no sale can be registered). Set with dl_set_warranty.';

CREATE TABLE "dl_logins" (
  "user_id" uuid NOT NULL,
  "contact_id" uuid NOT NULL,
  "linked_by" uuid NULL DEFAULT auth.uid(),
  "linked_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id"),
  CONSTRAINT "dl_logins_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "dl_logins_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "dl_logins_linked_by_fkey" FOREIGN KEY ("linked_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
CREATE INDEX "dl_logins_contact_id_idx" ON "dl_logins" ("contact_id");
COMMENT ON TABLE "dl_logins" IS 'Dealers: which dealer (customer list) a login with the Dealer role belongs to. A dealer may have several logins. Read and written only by the dl_ functions.';
ALTER TABLE "dl_logins" ENABLE ROW LEVEL SECURITY;

CREATE TABLE "dl_sales" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "unit_id" uuid NOT NULL,
  "contact_id" uuid NOT NULL,
  "customer_name" text NOT NULL,
  "customer_phone" text NOT NULL,
  "customer_address" text NOT NULL,
  "vehicle" text NULL,
  "sold_on" date NOT NULL,
  "warranty_months" integer NOT NULL,
  "warranty_until" date NOT NULL,
  "card_path" text NULL,
  "next_follow_up" date NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "cancelled_at" timestamptz NULL,
  "cancelled_by" uuid NULL,
  "cancel_reason" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "dl_sales_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "sm_units" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "dl_sales_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "dl_sales_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "dl_sales_cancelled_by_fkey" FOREIGN KEY ("cancelled_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "dl_sales_customer_name_check" CHECK ((length(btrim(customer_name)) >= 1) AND (length(customer_name) <= 120)),
  CONSTRAINT "dl_sales_customer_phone_check" CHECK (customer_phone ~ '^\+?[0-9]{10,15}$'::text),
  CONSTRAINT "dl_sales_customer_address_check" CHECK ((length(btrim(customer_address)) >= 1) AND (length(customer_address) <= 300)),
  CONSTRAINT "dl_sales_vehicle_check" CHECK (length(vehicle) <= 80),
  CONSTRAINT "dl_sales_warranty_check" CHECK (warranty_until > sold_on),
  CONSTRAINT "dl_sales_cancel_check" CHECK (((cancelled_at IS NULL) = (cancel_reason IS NULL)) AND (length(cancel_reason) <= 500))
);
CREATE UNIQUE INDEX "dl_sales_unit_id_key" ON "dl_sales" ("unit_id") WHERE (cancelled_at IS NULL);
CREATE INDEX "dl_sales_contact_id_idx" ON "dl_sales" ("contact_id");
COMMENT ON TABLE "dl_sales" IS 'Dealers: a battery the dealer sold to a customer, with the photo of the signed warranty card (bucket dealer-warranty-cards). The warranty runs warranty_months from sold_on. card_path null = an older sale the dealer entered without the card. next_follow_up = when the dealer contacts the customer next, every 3 months until the warranty ends (null = no more). One sale per battery; a wrong one is cancelled with a reason by the sales admin. Read and written only by the dl_ functions.';
ALTER TABLE "dl_sales" ENABLE ROW LEVEL SECURITY;

CREATE TABLE "dl_follow_ups" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "sale_id" uuid NOT NULL,
  "due_on" date NULL,
  "how" text NOT NULL,
  "result" text NOT NULL,
  "note" text NULL,
  "recorded_by" uuid NULL DEFAULT auth.uid(),
  "recorded_at" timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY ("id"),
  CONSTRAINT "dl_follow_ups_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "dl_sales" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "dl_follow_ups_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "dl_follow_ups_how_check" CHECK (how = ANY (ARRAY['call'::text, 'whatsapp'::text, 'visit'::text])),
  CONSTRAINT "dl_follow_ups_result_check" CHECK (result = ANY (ARRAY['ok'::text, 'problem'::text, 'no_answer'::text, 'stop'::text])),
  CONSTRAINT "dl_follow_ups_note_check" CHECK ((length(note) <= 500) AND ((result <> 'problem'::text) OR (length(btrim(note)) >= 1)))
);
CREATE INDEX "dl_follow_ups_sale_id_idx" ON "dl_follow_ups" ("sale_id", "recorded_at");
COMMENT ON TABLE "dl_follow_ups" IS 'Dealers: every contact with a customer after the sale: ok, problem (with what), no_answer (stays due) or stop (the customer does not want to be contacted). Never changed. Read and written only by the dl_ functions.';
ALTER TABLE "dl_follow_ups" ENABLE ROW LEVEL SECURITY;

CREATE TABLE "dl_entered" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "unit_id" uuid NOT NULL,
  "contact_id" uuid NOT NULL,
  "was_known" boolean NOT NULL,
  "entered_by" uuid NULL DEFAULT auth.uid(),
  "entered_at" timestamptz NOT NULL DEFAULT now(),
  "accepted_at" timestamptz NULL,
  "rejected_at" timestamptz NULL,
  "checked_by" uuid NULL,
  "reject_reason" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "dl_entered_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "sm_units" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "dl_entered_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "dl_entered_entered_by_fkey" FOREIGN KEY ("entered_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "dl_entered_checked_by_fkey" FOREIGN KEY ("checked_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "dl_entered_one_answer_check" CHECK ((accepted_at IS NULL) OR (rejected_at IS NULL)),
  CONSTRAINT "dl_entered_reject_check" CHECK (((rejected_at IS NULL) = (reject_reason IS NULL)) AND (length(reject_reason) <= 500))
);
CREATE UNIQUE INDEX "dl_entered_unit_id_key" ON "dl_entered" ("unit_id") WHERE (rejected_at IS NULL);
CREATE INDEX "dl_entered_contact_id_idx" ON "dl_entered" ("contact_id");
COMMENT ON TABLE "dl_entered" IS 'Dealers: a battery from before the app that the dealer entered by serial number; the sales admin accepts it or not. was_known = the supermarket already had it as dispatched without a dealer. Read and written only by the dl_ functions.';
ALTER TABLE "dl_entered" ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION "dl_dealer" () RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT l.contact_id FROM dl_logins l JOIN user_roles r ON r.user_id = l.user_id AND r.role = 'dealer' WHERE l.user_id = auth.uid();
$$;
COMMENT ON FUNCTION "dl_dealer" IS 'Dealers: the dealer the signed-in user belongs to (Dealer role and linked), else null.';

CREATE FUNCTION "dl_can" ("p_what" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT COALESCE(CASE p_what
  WHEN 'manage' THEN is_staff() AND sm_can('lead')
  WHEN 'dealer' THEN EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role = 'dealer')
  ELSE false END, false);
$$;
COMMENT ON FUNCTION "dl_can" IS 'Dealers: manage (sales admin, administrator: all dealers, logins, cancel a sale) or dealer (has the Dealer role; sees the own batteries once linked).';

CREATE FUNCTION "dl_next_follow_up" ("p_sold" date, "p_after" date, "p_until" date) RETURNS date LANGUAGE sql IMMUTABLE SET "search_path" = public AS $$
SELECT min(d) FROM (SELECT (p_sold + make_interval(months => 3 * n))::date AS d FROM generate_series(1, 100) n) x WHERE d > p_after AND d <= p_until;
$$;
COMMENT ON FUNCTION "dl_next_follow_up" IS 'Dealers: the first day after p_after that is 3, 6, 9… months after the sale and within the warranty; null = none left.';

CREATE FUNCTION "dl_unit_dealer" ("p_unit" uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT COALESCE(e.contact_id, d.contact_id) FROM sm_units u
  LEFT JOIN dl_entered e ON e.unit_id = u.id AND e.rejected_at IS NULL
  LEFT JOIN bi_dispatches d ON d.id = u.dispatch_id
 WHERE u.id = p_unit AND u.status = 'dispatched';
$$;
COMMENT ON FUNCTION "dl_unit_dealer" IS 'Dealers, internal: the dealer who has this battery (dispatched to them, or entered by them), else null. Not callable by users.';

CREATE FUNCTION "dl_card_allowed" ("p_name" text, "p_write" boolean) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF p_name IS NULL OR p_name !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' THEN RETURN false; END IF;
  IF p_write THEN
    RETURN COALESCE(dl_unit_dealer(split_part(p_name, '/', 1)::uuid) = dl_dealer(), false)
       AND NOT EXISTS (SELECT 1 FROM dl_sales s WHERE s.unit_id = split_part(p_name, '/', 1)::uuid AND s.cancelled_at IS NULL AND s.card_path IS NOT NULL);
  END IF;
  RETURN EXISTS (SELECT 1 FROM dl_sales s WHERE s.card_path = p_name AND (dl_can('manage') OR (s.cancelled_at IS NULL AND s.contact_id = dl_dealer())));
EXCEPTION WHEN invalid_text_representation THEN
  RETURN false;
END;
$$;
COMMENT ON FUNCTION "dl_card_allowed" IS 'May the signed-in user add (p_write) or see the warranty card photo with this file name (battery id / file)? Used by the storage policies of dealer-warranty-cards.';

CREATE FUNCTION "dl_check_card" ("p_unit" uuid, "p_card" text) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_saved boolean := true;
BEGIN
  IF p_card IS NULL OR split_part(p_card, '/', 1) <> p_unit::text OR NOT dl_card_allowed(p_card, true) THEN
    RAISE EXCEPTION 'Add a photo of the signed warranty card.' USING ERRCODE = 'check_violation';
  END IF;
  IF to_regclass('storage.objects') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = ''dealer-warranty-cards'' AND name = $1)' INTO v_saved USING p_card;
  END IF;
  IF NOT v_saved THEN
    RAISE EXCEPTION 'The photo of the warranty card was not saved. Add it again.' USING ERRCODE = 'check_violation';
  END IF;
END;
$$;
COMMENT ON FUNCTION "dl_check_card" IS 'Dealers, internal: the photo of the signed warranty card was uploaded for this battery. Not callable by users.';

CREATE FUNCTION "dl_register_sale" ("p_unit" uuid, "p_sale" jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_dealer uuid := dl_dealer();
  v_today date := (timezone('Asia/Kolkata', now()))::date;
  v_name text := NULLIF(btrim(p_sale->>'name'), '');
  v_phone text := regexp_replace(COALESCE(p_sale->>'phone', ''), '[\s-]', '', 'g');
  v_address text := NULLIF(btrim(p_sale->>'address'), '');
  v_vehicle text := NULLIF(btrim(p_sale->>'vehicle'), '');
  v_card text := p_sale->>'card_path';
  v_sold date;
  v_left date;
  v_until date;
  v_entered date;
  v_months integer;
  v_id uuid;
BEGIN
  IF v_dealer IS NULL THEN
    RAISE EXCEPTION 'Your login is not linked to a dealer yet. Ask Genie to link it.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- one sale per battery, also when two people save at once
  PERFORM 1 FROM sm_units WHERE id = p_unit FOR UPDATE;
  IF dl_unit_dealer(p_unit) IS DISTINCT FROM v_dealer THEN
    RAISE EXCEPTION 'Battery not found.' USING ERRCODE = 'no_data_found';
  END IF;
  SELECT (timezone('Asia/Kolkata', d.dispatched_at))::date, (timezone('Asia/Kolkata', e.entered_at))::date, p.warranty_months INTO v_left, v_entered, v_months
    FROM sm_units u JOIN sp_packs p ON p.id = u.pack_model_id LEFT JOIN bi_dispatches d ON d.id = u.dispatch_id
    LEFT JOIN dl_entered e ON e.unit_id = u.id AND e.rejected_at IS NULL WHERE u.id = p_unit;
  IF EXISTS (SELECT 1 FROM dl_sales WHERE unit_id = p_unit AND cancelled_at IS NULL) THEN
    RAISE EXCEPTION 'The sale of this battery is already registered.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM dl_check_customer(v_name, v_phone, v_address, v_vehicle);
  BEGIN
    v_sold := (p_sale->>'sold_on')::date;
  EXCEPTION WHEN OTHERS THEN
    v_sold := NULL;
  END;
  IF v_entered IS NOT NULL THEN
    IF v_sold IS NULL OR v_sold > v_today OR v_sold < v_today - 3650 THEN
      RAISE EXCEPTION 'Check the date of sale: today or earlier.' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF v_sold IS NULL OR v_sold > v_today OR v_sold < v_left THEN
    RAISE EXCEPTION 'Check the date of sale: from the day the battery left Genie (%) until today.', to_char(v_left, 'DD-MM-YYYY') USING ERRCODE = 'check_violation';
  END IF;
  IF v_months IS NULL THEN
    RAISE EXCEPTION 'Genie has not set the warranty of this battery yet. Ask Genie, then register the sale.' USING ERRCODE = 'check_violation';
  END IF;
  -- an older sale, from before the battery was entered, may be without the card
  IF v_card IS NOT NULL OR v_entered IS NULL OR v_sold >= v_entered THEN
    PERFORM dl_check_card(p_unit, v_card);
  END IF;
  v_until := (v_sold + make_interval(months => v_months) - interval '1 day')::date;
  INSERT INTO dl_sales (unit_id, contact_id, customer_name, customer_phone, customer_address, vehicle, sold_on, warranty_months, warranty_until, card_path, next_follow_up)
  VALUES (p_unit, v_dealer, v_name, v_phone, v_address, v_vehicle, v_sold, v_months, v_until, v_card, dl_next_follow_up(v_sold, GREATEST(v_sold, v_today - 1), v_until))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
COMMENT ON FUNCTION "dl_register_sale" IS 'Dealers: the dealer sold one of the own batteries: {name, phone, address, vehicle, sold_on, card_path}. The warranty (months of this battery) starts on the day of sale; the first follow-up is due 3 months later. Without the card only for a battery the dealer entered, sold before that day.';

CREATE FUNCTION "dl_check_customer" ("p_name" text, "p_phone" text, "p_address" text, "p_vehicle" text) RETURNS void LANGUAGE plpgsql IMMUTABLE SET "search_path" = public AS $$
BEGIN
  IF p_name IS NULL OR length(p_name) > 120 THEN
    RAISE EXCEPTION 'Type the customer name.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_phone IS NULL OR p_phone !~ '^\+?[0-9]{10,15}$' THEN
    RAISE EXCEPTION 'Check the mobile number: 10 numbers.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_address IS NULL OR length(p_address) > 300 THEN
    RAISE EXCEPTION 'Type the customer address.' USING ERRCODE = 'check_violation';
  END IF;
  IF length(p_vehicle) > 80 THEN
    RAISE EXCEPTION 'The vehicle is too long.' USING ERRCODE = 'check_violation';
  END IF;
END;
$$;
COMMENT ON FUNCTION "dl_check_customer" IS 'Dealers, internal: customer details of a sale. Not callable by users.';

CREATE FUNCTION "dl_change_customer" ("p_sale" uuid, "p_customer" jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_name text := NULLIF(btrim(p_customer->>'name'), '');
  v_phone text := regexp_replace(COALESCE(p_customer->>'phone', ''), '[\s-]', '', 'g');
  v_address text := NULLIF(btrim(p_customer->>'address'), '');
  v_vehicle text := NULLIF(btrim(p_customer->>'vehicle'), '');
BEGIN
  PERFORM dl_check_customer(v_name, v_phone, v_address, v_vehicle);
  UPDATE dl_sales SET customer_name = v_name, customer_phone = v_phone, customer_address = v_address, vehicle = v_vehicle
   WHERE id = p_sale AND cancelled_at IS NULL AND (dl_can('manage') OR contact_id = dl_dealer());
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale not found.' USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;
COMMENT ON FUNCTION "dl_change_customer" IS 'Dealers: the dealer (own sales) or sales admin corrects {name, phone, address, vehicle}. Date, battery and card do not change: cancel the sale instead.';

CREATE FUNCTION "dl_cancel_sale" ("p_sale" uuid, "p_reason" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT dl_can('manage') THEN
    RAISE EXCEPTION 'Only the sales admin cancels a registered sale.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Type why the sale is cancelled.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE dl_sales SET cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = btrim(p_reason), next_follow_up = NULL WHERE id = p_sale AND cancelled_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale not found.' USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;
COMMENT ON FUNCTION "dl_cancel_sale" IS 'Dealers, sales admin: a wrong or returned sale; the battery goes back to the dealer''s stock and can be registered again.';

CREATE FUNCTION "dl_add_card" ("p_sale" uuid, "p_card" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_sale dl_sales%ROWTYPE;
BEGIN
  SELECT * INTO v_sale FROM dl_sales WHERE id = p_sale AND cancelled_at IS NULL AND contact_id = dl_dealer() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale not found.' USING ERRCODE = 'no_data_found';
  END IF;
  PERFORM dl_check_card(v_sale.unit_id, p_card);
  UPDATE dl_sales SET card_path = p_card WHERE id = p_sale;
END;
$$;
COMMENT ON FUNCTION "dl_add_card" IS 'Dealers: the photo of the signed warranty card for an older sale registered without it. A saved card does not change.';

CREATE FUNCTION "dl_add_old" ("p_model" uuid, "p_serials" text[]) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_dealer uuid := dl_dealer();
  v_serials text[] := ARRAY(SELECT btrim(s) FROM unnest(p_serials) s WHERE btrim(s) <> '');
  v_serial text;
  v_unit sm_units%ROWTYPE;
  v_known boolean;
  v_n integer;
BEGIN
  IF v_dealer IS NULL THEN
    RAISE EXCEPTION 'Your login is not linked to a dealer yet. Ask Genie to link it.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM sp_packs WHERE id = p_model) THEN
    RAISE EXCEPTION 'Choose the battery from the list.' USING ERRCODE = 'check_violation';
  END IF;
  IF cardinality(v_serials) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Type the serial numbers (1 to 100 at a time).' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  FOREACH v_serial IN ARRAY v_serials LOOP
    IF length(v_serial) > 60 THEN
      RAISE EXCEPTION 'Serial number % is too long.', left(v_serial, 20) USING ERRCODE = 'check_violation';
    END IF;
    SELECT * INTO v_unit FROM sm_units WHERE status <> 'removed' AND (upper(serial) = upper(v_serial) OR upper(number) = upper(v_serial)) LIMIT 1;
    v_known := FOUND;
    IF v_known AND dl_unit_dealer(v_unit.id) = v_dealer THEN
      RAISE EXCEPTION 'Serial number % is already in your list.', v_serial USING ERRCODE = 'unique_violation';
    END IF;
    IF v_known AND (v_unit.status <> 'dispatched' OR v_unit.dispatch_id IS NOT NULL OR dl_unit_dealer(v_unit.id) IS NOT NULL) THEN
      RAISE EXCEPTION 'Serial number % is already in Genie''s records. Ask Genie.', v_serial USING ERRCODE = 'unique_violation';
    END IF;
    IF NOT v_known THEN
      SELECT COALESCE(max(substring(number FROM 4)::integer), 0) + 1 INTO v_n FROM sm_units WHERE number LIKE 'OB-%';
      INSERT INTO sm_units (number, serial, pack_model_id, stage, status, ended_at, ended_by)
      VALUES ('OB-' || lpad(v_n::text, GREATEST(5, length(v_n::text)), '0'), v_serial, p_model, 'finished', 'dispatched', now(), auth.uid()) RETURNING * INTO v_unit;
    END IF;
    INSERT INTO dl_entered (unit_id, contact_id, was_known) VALUES (v_unit.id, v_dealer, v_known);
  END LOOP;
  RETURN cardinality(v_serials);
END;
$$;
COMMENT ON FUNCTION "dl_add_old" IS 'Dealers: the dealer enters batteries from before the app by serial number (number OB-NNNNN in the supermarket, never in stock). A battery the supermarket knows as dispatched without a dealer is taken over with its own model. The sales admin checks them (dl_check_old).';

CREATE FUNCTION "dl_check_old" ("p_entries" uuid[], "p_accept" boolean, "p_reason" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_reason text := NULLIF(btrim(p_reason), '');
  v_entry dl_entered%ROWTYPE;
  v_n integer := 0;
BEGIN
  IF NOT dl_can('manage') THEN
    RAISE EXCEPTION 'Only the sales admin checks batteries a dealer entered.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_accept IS NULL OR (NOT p_accept AND (v_reason IS NULL OR length(v_reason) > 500)) THEN
    RAISE EXCEPTION 'Type why the battery is not accepted.' USING ERRCODE = 'check_violation';
  END IF;
  FOR v_entry IN SELECT * FROM dl_entered WHERE id = ANY (p_entries) AND accepted_at IS NULL AND rejected_at IS NULL FOR UPDATE LOOP
    v_n := v_n + 1;
    IF p_accept THEN
      UPDATE dl_entered SET accepted_at = now(), checked_by = auth.uid() WHERE id = v_entry.id;
    ELSE
      UPDATE dl_sales SET cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = v_reason, next_follow_up = NULL WHERE unit_id = v_entry.unit_id AND cancelled_at IS NULL;
      UPDATE dl_entered SET rejected_at = now(), checked_by = auth.uid(), reject_reason = v_reason WHERE id = v_entry.id;
      IF NOT v_entry.was_known THEN
        UPDATE sm_units SET status = 'removed', removed_reason = v_reason WHERE id = v_entry.unit_id;
      END IF;
    END IF;
  END LOOP;
  IF v_n = 0 THEN
    RAISE EXCEPTION 'These batteries are already checked.' USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;
COMMENT ON FUNCTION "dl_check_old" IS 'Dealers, sales admin: accept batteries a dealer entered, or not, with the reason the dealer sees (also cancels a registered sale; the serial number can be entered again).';

CREATE FUNCTION "dl_set_warranty" ("p_model" uuid, "p_months" integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT dl_can('manage') THEN
    RAISE EXCEPTION 'Only the sales admin sets the warranty.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_months IS NULL OR p_months NOT BETWEEN 1 AND 240 THEN
    RAISE EXCEPTION 'Type the warranty in months (1 to 240).' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE sp_packs SET warranty_months = p_months WHERE id = p_model;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Battery not found.' USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;
COMMENT ON FUNCTION "dl_set_warranty" IS 'Dealers, sales admin: warranty months of a battery model, for sales registered from now on; registered sales keep theirs.';

CREATE FUNCTION "dl_follow_up" ("p_sale" uuid, "p_how" text, "p_result" text, "p_note" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_sale dl_sales%ROWTYPE;
  v_today date := (timezone('Asia/Kolkata', now()))::date;
  v_note text := NULLIF(btrim(p_note), '');
BEGIN
  SELECT * INTO v_sale FROM dl_sales WHERE id = p_sale AND cancelled_at IS NULL AND (dl_can('manage') OR contact_id = dl_dealer()) FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF p_how IS NULL OR p_how NOT IN ('call', 'whatsapp', 'visit') THEN
    RAISE EXCEPTION 'Choose call, WhatsApp or visit.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_result IS NULL OR p_result NOT IN ('ok', 'problem', 'no_answer', 'stop') THEN
    RAISE EXCEPTION 'Choose what the customer said.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_result = 'problem' AND v_note IS NULL THEN
    RAISE EXCEPTION 'Type what the problem is.' USING ERRCODE = 'check_violation';
  END IF;
  IF length(v_note) > 500 THEN
    RAISE EXCEPTION 'The note is too long.' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO dl_follow_ups (sale_id, due_on, how, result, note) VALUES (p_sale, v_sale.next_follow_up, p_how, p_result, v_note);
  IF p_result = 'stop' THEN
    UPDATE dl_sales SET next_follow_up = NULL WHERE id = p_sale;
  ELSIF p_result <> 'no_answer' AND v_sale.next_follow_up <= v_today + 14 THEN
    -- a late one also counts for the next when that is less than 30 days away
    UPDATE dl_sales SET next_follow_up = dl_next_follow_up(sold_on, GREATEST(next_follow_up, v_today + 30), warranty_until) WHERE id = p_sale;
  END IF;
END;
$$;
COMMENT ON FUNCTION "dl_follow_up" IS 'Dealers: the dealer (own customers) or sales admin contacted the customer. ok or problem: the next one is due 3 months on (from 14 days before the due day; an earlier contact is only noted); no_answer: stays due; stop: no more follow-ups.';

CREATE FUNCTION "dl_link_login" ("p_user" uuid, "p_contact" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT dl_can('manage') THEN
    RAISE EXCEPTION 'Only the sales admin links a dealer login.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_contact IS NULL THEN
    DELETE FROM dl_logins WHERE user_id = p_user;
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = p_user AND role = 'dealer') THEN
    RAISE EXCEPTION 'This login does not have the Dealer role.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM contacts WHERE id = p_contact AND contact_type = 'customer') THEN
    RAISE EXCEPTION 'Choose the dealer from the list.' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO dl_logins (user_id, contact_id) VALUES (p_user, p_contact)
  ON CONFLICT (user_id) DO UPDATE SET contact_id = EXCLUDED.contact_id, linked_by = auth.uid(), linked_at = now();
END;
$$;
COMMENT ON FUNCTION "dl_link_login" IS 'Dealers, sales admin: this login belongs to this dealer (p_contact null = no longer). The administrator creates the login with the Dealer role first.';

CREATE FUNCTION "dl_login_list" () RETURNS TABLE ("user_id" uuid, "name" text, "email" text, "contact_id" uuid, "last_sign_in" timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.id, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email), u.email::text, l.contact_id, u.last_sign_in_at
  FROM auth.users u JOIN user_roles r ON r.user_id = u.id AND r.role = 'dealer' LEFT JOIN dl_logins l ON l.user_id = u.id
 WHERE dl_can('manage');
$$;
COMMENT ON FUNCTION "dl_login_list" IS 'Dealers, sales admin: every login with the Dealer role and the dealer it is linked to.';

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
COMMENT ON FUNCTION "dl_batteries" IS 'Dealers: {dealer, terms, models, not_accepted, batteries}: the batteries of the signed-in dealer (sales admin: of every dealer), dispatched to them or entered by them, with their sale, customer and follow-ups; the battery models with their warranty months, without prices.';

-- Signed-in users only (Atlas does not track GRANT / REVOKE here); each function checks the right inside.
REVOKE ALL ON FUNCTION dl_dealer(),
  dl_unit_dealer(uuid),
  dl_next_follow_up(date, date, date),
  dl_check_card(uuid, text),
  dl_check_customer(text, text, text, text),
  dl_can(text),
  dl_card_allowed(text, boolean),
  dl_register_sale(uuid, jsonb),
  dl_add_card(uuid, text),
  dl_add_old(uuid, text[]),
  dl_check_old(uuid[], boolean, text),
  dl_set_warranty(uuid, integer),
  dl_change_customer(uuid, jsonb),
  dl_cancel_sale(uuid, text),
  dl_follow_up(uuid, text, text, text),
  dl_link_login(uuid, uuid),
  dl_login_list(),
  dl_batteries() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION dl_can(text),
  dl_card_allowed(text, boolean),
  dl_register_sale(uuid, jsonb),
  dl_add_card(uuid, text),
  dl_add_old(uuid, text[]),
  dl_check_old(uuid[], boolean, text),
  dl_set_warranty(uuid, integer),
  dl_change_customer(uuid, jsonb),
  dl_cancel_sale(uuid, text),
  dl_follow_up(uuid, text, text, text),
  dl_link_login(uuid, uuid),
  dl_login_list(),
  dl_batteries() TO authenticated, service_role;

INSERT INTO role_catalog (role, label, description)
VALUES ('dealer', 'Dealer', 'For dealers outside the company: sees only the batteries sent to them, registers sales with the signed warranty card and follows up with their customers. Link the login to the dealer in Sales → Dealers. Do not combine with other roles.')
ON CONFLICT (role) DO NOTHING;

-- The private photo store (Supabase storage, not tracked by Atlas; also in storage-setup.sql). No change or delete from the app.
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES ('dealer-warranty-cards', 'dealer-warranty-cards', false, 3145728, ARRAY['image/jpeg'])
    ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
    DROP POLICY IF EXISTS "Warranty cards added" ON storage.objects;
    CREATE POLICY "Warranty cards added" ON storage.objects
      FOR INSERT TO authenticated WITH CHECK (bucket_id = 'dealer-warranty-cards' AND public.dl_card_allowed(name, true));
    DROP POLICY IF EXISTS "Warranty cards read" ON storage.objects;
    CREATE POLICY "Warranty cards read" ON storage.objects
      FOR SELECT TO authenticated USING (bucket_id = 'dealer-warranty-cards' AND public.dl_card_allowed(name, false));
  END IF;
END $$;

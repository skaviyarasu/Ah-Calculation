-- KAN-232: warranty price segments. The admin keeps a list of warranty options (name, months, terms printed on
-- the price list) and a price per Wh for each chemistry and warranty option; the salesperson picks the warranty
-- and the price follows. sp_rates keeps the GST % per chemistry; its price per Wh moves to the default warranty
-- option "Standard warranty" (seeded here with today's rates). Shaped like canonical price_rate with a warranty
-- option dimension (owner-approved exception, 25 Dec 2026).
-- KAN-233: order value. Price lists carry quantities, a value before and with GST and kWh; an order can be placed
-- from a price list that has not expired (one order per price list) and keeps its warranty.

-- create "sp_warranties" table
CREATE TABLE "sp_warranties" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "months" integer NULL,
  "terms" text NULL,
  "is_default" boolean NOT NULL DEFAULT false,
  "active" boolean NOT NULL DEFAULT true,
  "seq" integer NOT NULL DEFAULT 100,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_warranties_name_key" UNIQUE ("name"),
  CONSTRAINT "sp_warranties_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_warranties_name_check" CHECK ((length(btrim(name)) >= 1) AND (length(name) <= 60)),
  CONSTRAINT "sp_warranties_months_check" CHECK ((months IS NULL) OR ((months >= 1) AND (months <= 240))),
  CONSTRAINT "sp_warranties_terms_check" CHECK ((terms IS NULL) OR (length(terms) <= 600)),
  CONSTRAINT "sp_warranties_default_active_check" CHECK ((NOT is_default) OR active)
);
CREATE UNIQUE INDEX "sp_warranties_one_default_idx" ON "sp_warranties" ("is_default") WHERE is_default;
COMMENT ON TABLE "sp_warranties" IS 'Warranty options the sales team prices by (KAN-232): name, months (optional), terms printed on the price list; one default (the Price calculator and pipeline estimates use it); retired (active = false), never deleted.';
ALTER TABLE "sp_warranties" ENABLE ROW LEVEL SECURITY;

-- create "sp_warranty_rates" table
CREATE TABLE "sp_warranty_rates" (
  "warranty_id" uuid NOT NULL,
  "chemistry" text NOT NULL,
  "rate_per_wh" numeric(12,4) NOT NULL,
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("warranty_id", "chemistry"),
  CONSTRAINT "sp_warranty_rates_warranty_id_fkey" FOREIGN KEY ("warranty_id") REFERENCES "sp_warranties" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_warranty_rates_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_warranty_rates_chemistry_check" CHECK (chemistry = ANY (ARRAY['LFP'::text, 'NMC'::text])),
  CONSTRAINT "sp_warranty_rates_rate_per_wh_check" CHECK (rate_per_wh >= (0)::numeric)
);
COMMENT ON TABLE "sp_warranty_rates" IS 'Price per Wh before GST for each warranty option and chemistry, set by the admin (KAN-232). Pack price = V × Ah × rate_per_wh; GST % from sp_rates. Every change goes into sp_rate_history.';
ALTER TABLE "sp_warranty_rates" ENABLE ROW LEVEL SECURITY;

-- seed the default warranty option with today's prices, then move the price out of sp_rates
INSERT INTO "sp_warranties" ("name", "is_default", "seq", "created_by") VALUES ('Standard warranty', true, 10, NULL);
INSERT INTO "sp_warranty_rates" ("warranty_id", "chemistry", "rate_per_wh", "updated_at", "updated_by")
SELECT w.id, r.chemistry, r.rate_per_wh, r.updated_at, r.updated_by FROM sp_rates r CROSS JOIN sp_warranties w WHERE w.is_default;

-- rate history: which warranty option a price change was for (older changes = the standard warranty)
ALTER TABLE "sp_rate_history" ADD COLUMN "warranty_id" uuid NULL, ADD CONSTRAINT "sp_rate_history_warranty_id_fkey" FOREIGN KEY ("warranty_id") REFERENCES "sp_warranties" ("id") ON UPDATE NO ACTION ON DELETE SET NULL;
UPDATE "sp_rate_history" SET "warranty_id" = (SELECT id FROM sp_warranties WHERE is_default) WHERE old_rate IS DISTINCT FROM new_rate;
COMMENT ON TABLE "sp_rate_history" IS 'Every change of a price per Wh (warranty_id = the warranty option, KAN-232) or of a chemistry''s GST % (warranty_id null, rates null), written by triggers (KAN-139, KAN-140). Rates entered per kWh before KAN-140 were divided by 1000.';

-- sp_rates keeps GST % only
DROP TRIGGER "sp_rates_log" ON "sp_rates";
ALTER TABLE "sp_rates" DROP COLUMN "rate_per_wh";
COMMENT ON TABLE "sp_rates" IS 'GST % for each chemistry, set by the admin (KAN-139); the price per Wh is per warranty option in sp_warranty_rates (KAN-232).';
CREATE OR REPLACE FUNCTION "sp_rates_log" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO sp_rate_history (chemistry, old_gst_pct, new_gst_pct, changed_by) VALUES (NEW.chemistry, NULL, NEW.gst_pct, auth.uid());
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.gst_pct IS DISTINCT FROM OLD.gst_pct THEN
      INSERT INTO sp_rate_history (chemistry, old_gst_pct, new_gst_pct, changed_by) VALUES (NEW.chemistry, OLD.gst_pct, NEW.gst_pct, auth.uid());
    END IF;
  ELSE
    INSERT INTO sp_rate_history (chemistry, old_gst_pct, new_gst_pct, changed_by) VALUES (OLD.chemistry, OLD.gst_pct, NULL, auth.uid());
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER "sp_rates_log" AFTER INSERT OR DELETE OR UPDATE ON "sp_rates" FOR EACH ROW EXECUTE FUNCTION "sp_rates_log"();

-- create "sp_warranty_rates_log" function: every price change into the history
CREATE FUNCTION "sp_warranty_rates_log" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO sp_rate_history (chemistry, warranty_id, old_rate, new_rate, changed_by) VALUES (NEW.chemistry, NEW.warranty_id, NULL, NEW.rate_per_wh, auth.uid());
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.rate_per_wh IS DISTINCT FROM OLD.rate_per_wh THEN
      INSERT INTO sp_rate_history (chemistry, warranty_id, old_rate, new_rate, changed_by) VALUES (NEW.chemistry, NEW.warranty_id, OLD.rate_per_wh, NEW.rate_per_wh, auth.uid());
    END IF;
  ELSE
    INSERT INTO sp_rate_history (chemistry, warranty_id, old_rate, new_rate, changed_by) VALUES (OLD.chemistry, OLD.warranty_id, OLD.rate_per_wh, NULL, auth.uid());
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER "sp_warranty_rates_log" AFTER INSERT OR DELETE OR UPDATE ON "sp_warranty_rates" FOR EACH ROW EXECUTE FUNCTION "sp_warranty_rates_log"();
CREATE TRIGGER "sp_warranty_rates_stamp" BEFORE INSERT OR UPDATE ON "sp_warranty_rates" FOR EACH ROW EXECUTE FUNCTION "sp_rates_stamp"();

-- create "sp_set_default_warranty" function: the admin makes another active option the default
CREATE FUNCTION "sp_set_default_warranty" ("p_warranty_id" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT sp_can('manage_prices') THEN
    RAISE EXCEPTION 'Only the admin sets the default warranty.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM sp_warranties WHERE id = p_warranty_id AND active) THEN
    RAISE EXCEPTION 'Choose a warranty option that is in use.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE sp_warranties SET is_default = false WHERE is_default AND id <> p_warranty_id;
  UPDATE sp_warranties SET is_default = true WHERE id = p_warranty_id;
END;
$$;

-- warranty options and their prices: read by the sales team, managed by the admin; never deleted
CREATE POLICY "Warranties readable" ON "sp_warranties" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('use_price_calculator'::text) OR sp_can('manage_prices'::text));
CREATE POLICY "Warranties added" ON "sp_warranties" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (sp_can('manage_prices'::text));
CREATE POLICY "Warranties changed" ON "sp_warranties" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (sp_can('manage_prices'::text)) WITH CHECK (sp_can('manage_prices'::text));
CREATE POLICY "Warranty rates readable" ON "sp_warranty_rates" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('use_price_calculator'::text) OR sp_can('manage_prices'::text));
CREATE POLICY "Warranty rates managed" ON "sp_warranty_rates" AS PERMISSIVE FOR ALL TO PUBLIC USING (sp_can('manage_prices'::text)) WITH CHECK (sp_can('manage_prices'::text));

-- price lists: the warranty as sent, and (KAN-233) the value of the quantities quoted
ALTER TABLE "sp_price_lists"
  ADD COLUMN "warranty_id" uuid NULL,
  ADD COLUMN "warranty_name" text NULL,
  ADD COLUMN "warranty_months" integer NULL,
  ADD COLUMN "warranty_terms" text NULL,
  ADD COLUMN "value_excl_gst" numeric(14,2) NULL,
  ADD COLUMN "value_with_gst" numeric(14,2) NULL,
  ADD COLUMN "kwh" numeric(14,5) NULL,
  ADD CONSTRAINT "sp_price_lists_warranty_id_fkey" FOREIGN KEY ("warranty_id") REFERENCES "sp_warranties" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  ADD CONSTRAINT "sp_price_lists_warranty_check" CHECK (((warranty_id IS NULL) OR (warranty_name IS NOT NULL)) AND ((warranty_name IS NULL) OR (length(warranty_name) <= 60)) AND ((warranty_terms IS NULL) OR (length(warranty_terms) <= 600))),
  ADD CONSTRAINT "sp_price_lists_value_check" CHECK (((value_excl_gst IS NULL) = (kwh IS NULL)) AND ((value_excl_gst IS NULL) = (value_with_gst IS NULL)) AND ((value_excl_gst IS NULL) OR ((value_excl_gst >= (0)::numeric) AND (value_with_gst >= value_excl_gst) AND (kwh > (0)::numeric))));
CREATE INDEX "sp_price_lists_warranty_id_idx" ON "sp_price_lists" ("warranty_id");
COMMENT ON TABLE "sp_price_lists" IS 'Price lists shared or downloaded for a lead, as sent (lead details, warranty, battery lines with quantities and prices, value before and with GST, kWh), valid until list_date + 7 days; resent_from = an older price list sent again. Lists sent before KAN-233 have no quantities (value null). Add-only (KAN-143, KAN-232, KAN-233).';

-- orders: placed from a price list (one order per price list) and with the warranty sold
ALTER TABLE "sp_orders"
  ADD COLUMN "price_list_id" uuid NULL,
  ADD COLUMN "warranty_id" uuid NULL,
  ADD COLUMN "warranty_name" text NULL,
  ADD CONSTRAINT "sp_orders_price_list_id_fkey" FOREIGN KEY ("price_list_id") REFERENCES "sp_price_lists" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  ADD CONSTRAINT "sp_orders_warranty_id_fkey" FOREIGN KEY ("warranty_id") REFERENCES "sp_warranties" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
CREATE UNIQUE INDEX "sp_orders_price_list_id_idx" ON "sp_orders" ("price_list_id") WHERE (price_list_id IS NOT NULL);
CREATE INDEX "sp_orders_warranty_id_idx" ON "sp_orders" ("warranty_id");
COMMENT ON TABLE "sp_orders" IS 'An order won on a lead: owner = the lead''s salesperson when placed (gets the credit), order value before GST as agreed (never blocked), price-list value and kWh worked out when placed at the warranty''s price per Wh, repeat when the lead had an earlier order; the price list it was placed from (one order per price list) and the warranty (KAN-232, KAN-233); delivered and paid dates; the admin validates the value afterwards (pending / validated / discuss with a note) (KAN-145).';

CREATE OR REPLACE FUNCTION "sp_orders_guard" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.lead_id, NEW.owner_id, NEW.list_value, NEW.kwh, NEW.is_repeat, NEW.created_by, NEW.created_at, NEW.warranty_id, NEW.warranty_name)
     IS DISTINCT FROM (OLD.lead_id, OLD.owner_id, OLD.list_value, OLD.kwh, OLD.is_repeat, OLD.created_by, OLD.created_at, OLD.warranty_id, OLD.warranty_name)
     OR (NEW.price_list_id IS DISTINCT FROM OLD.price_list_id AND NEW.price_list_id IS NOT NULL) THEN
    RAISE EXCEPTION 'The lead, salesperson, packs, kWh, warranty and price list of an order cannot be changed. Delete the order and place it again.' USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.validation, NEW.validation_note) IS DISTINCT FROM (OLD.validation, OLD.validation_note) THEN
    IF NOT sp_is_sales_admin() THEN
      RAISE EXCEPTION 'Only the admin validates an order value.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.validated_by := CASE WHEN NEW.validation = 'pending' THEN NULL ELSE auth.uid() END;
    NEW.validated_at := CASE WHEN NEW.validation = 'pending' THEN NULL ELSE timezone('utc'::text, now()) END;
  ELSIF NEW.value_excl_gst IS DISTINCT FROM OLD.value_excl_gst AND NOT sp_is_sales_admin() THEN
    -- a salesperson changed the value: the admin looks again
    NEW.validation := 'pending';
    NEW.validation_note := NULL;
    NEW.validated_by := NULL;
    NEW.validated_at := NULL;
  ELSE
    NEW.validated_by := OLD.validated_by;
    NEW.validated_at := OLD.validated_at;
  END IF;
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

-- sp_place_order: the warranty (given, the price list's, or the default) prices the list value; optional price list
DROP FUNCTION "sp_place_order" (uuid, date, numeric, text, jsonb);
CREATE FUNCTION "sp_place_order" ("p_lead_id" uuid, "p_order_date" date, "p_value" numeric, "p_note" text, "p_lines" jsonb, "p_warranty_id" uuid DEFAULT NULL, "p_price_list_id" uuid DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_lead sp_leads%ROWTYPE;
  v_list sp_price_lists%ROWTYPE;
  v_warranty sp_warranties%ROWTYPE;
  v_order uuid;
  v_line jsonb;
  v_pack sp_packs%ROWTYPE;
  v_qty integer;
  v_rate numeric;
  v_kwh numeric := 0;
  v_value numeric := 0;
  v_unpriced boolean := false;
  v_seen uuid[] := '{}';
  v_today date := (timezone('Asia/Kolkata'::text, now()))::date;
BEGIN
  IF NOT sp_can('use_price_calculator') THEN
    RAISE EXCEPTION 'You do not have access to sales.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_lead FROM sp_leads WHERE id = p_lead_id;
  IF NOT FOUND OR NOT sp_lead_owner_ok(v_lead.owner_id) THEN
    RAISE EXCEPTION 'Lead not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF p_value IS NULL OR p_value <= 0 THEN
    RAISE EXCEPTION 'Type the order value before GST.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_order_date IS NULL OR p_order_date > v_today + 1 THEN
    RAISE EXCEPTION 'The order date cannot be in the future.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Add at least one battery to the order.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_price_list_id IS NOT NULL THEN
    SELECT * INTO v_list FROM sp_price_lists WHERE id = p_price_list_id AND lead_id = p_lead_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That price list is not one sent to this lead.' USING ERRCODE = 'check_violation';
    END IF;
    IF v_list.valid_until < v_today THEN
      RAISE EXCEPTION 'This price list has expired: send a new price list at today''s prices first.' USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM sp_orders WHERE price_list_id = p_price_list_id) THEN
      RAISE EXCEPTION 'An order was already placed from this price list.' USING ERRCODE = 'unique_violation';
    END IF;
  END IF;
  -- the warranty sold: as asked, else the price list's, else the default
  IF p_warranty_id IS NOT NULL THEN
    SELECT * INTO v_warranty FROM sp_warranties WHERE id = p_warranty_id;
    IF NOT FOUND OR (NOT v_warranty.active AND p_warranty_id IS DISTINCT FROM v_list.warranty_id) THEN
      RAISE EXCEPTION 'Choose a warranty option that is in use.' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF v_list.warranty_id IS NOT NULL THEN
    SELECT * INTO v_warranty FROM sp_warranties WHERE id = v_list.warranty_id;
  ELSE
    SELECT * INTO v_warranty FROM sp_warranties WHERE is_default;
  END IF;
  -- check the lines and work out kWh and the price-list value first
  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    SELECT * INTO v_pack FROM sp_packs WHERE id = (v_line->>'pack_id')::uuid;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'A battery on the order is not in the pack list.' USING ERRCODE = 'check_violation';
    END IF;
    IF v_pack.id = ANY (v_seen) THEN
      RAISE EXCEPTION 'A battery is on the order twice; add the quantities together.' USING ERRCODE = 'check_violation';
    END IF;
    v_seen := v_seen || v_pack.id;
    v_qty := (v_line->>'quantity')::integer;
    IF v_qty IS NULL OR v_qty < 1 OR v_qty > 1000000 THEN
      RAISE EXCEPTION 'Type how many of each battery (1 or more).' USING ERRCODE = 'check_violation';
    END IF;
    v_rate := NULL;
    SELECT rate_per_wh INTO v_rate FROM sp_warranty_rates WHERE warranty_id = v_warranty.id AND chemistry = v_pack.chemistry;
    v_kwh := v_kwh + v_pack.voltage_v * v_pack.capacity_ah * v_qty / 1000;
    IF v_rate IS NULL THEN
      v_unpriced := true;
    ELSE
      v_value := v_value + round(v_pack.voltage_v * v_pack.capacity_ah * v_rate, 2) * v_qty;
    END IF;
  END LOOP;
  INSERT INTO sp_orders (lead_id, owner_id, order_date, value_excl_gst, list_value, kwh, is_repeat, note, price_list_id, warranty_id, warranty_name)
  VALUES (p_lead_id, v_lead.owner_id, p_order_date, round(p_value, 2), CASE WHEN v_unpriced THEN NULL ELSE v_value END, v_kwh,
          EXISTS (SELECT 1 FROM sp_orders o WHERE o.lead_id = p_lead_id),
          NULLIF(btrim(p_note), ''), p_price_list_id, v_warranty.id, v_warranty.name)
  RETURNING id INTO v_order;
  INSERT INTO sp_order_lines (order_id, pack_id, chemistry, voltage_v, capacity_ah, quantity, list_unit_price)
  SELECT v_order, p.id, p.chemistry, p.voltage_v, p.capacity_ah, (l->>'quantity')::integer,
         CASE WHEN r.rate_per_wh IS NULL THEN NULL ELSE round(p.voltage_v * p.capacity_ah * r.rate_per_wh, 2) END
    FROM jsonb_array_elements(p_lines) l
    JOIN sp_packs p ON p.id = (l->>'pack_id')::uuid
    LEFT JOIN sp_warranty_rates r ON r.chemistry = p.chemistry AND r.warranty_id = v_warranty.id;
  IF v_lead.stage IS DISTINCT FROM 'customer' THEN
    UPDATE sp_leads SET stage = 'customer' WHERE id = p_lead_id;
  END IF;
  RETURN v_order;
END;
$$;
COMMENT ON FUNCTION "sp_place_order" IS 'KAN-145 / KAN-232 / KAN-233: place an order on a lead; kWh and the price-list value at the warranty''s price per Wh are worked out here; optional price list it was placed from (sent to the lead, not expired, one order per list).';

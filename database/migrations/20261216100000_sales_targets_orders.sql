-- KAN-145: monthly sales targets in kWh and revenue (before GST), and orders that count toward them.
-- The admin sets each salesperson's target per month (optional LFP / NMC kWh split); every change is kept.
-- An order is placed on a lead (our packs + quantity, order value before GST as agreed with the customer);
-- the database keeps each pack's V and Ah and works out kWh and the price-list value at that moment, so a
-- later price or pack change does not alter it. Order value is never blocked; the admin validates it later
-- (Validated, or Needs discussion with a note). Placing an order moves the lead to stage Customer.

-- create "sp_targets" table
CREATE TABLE "sp_targets" (
  "owner_id" uuid NOT NULL,
  "month" date NOT NULL,
  "kwh_target" numeric(12,3) NOT NULL,
  "revenue_target" numeric(14,2) NOT NULL,
  "lfp_kwh" numeric(12,3) NULL,
  "nmc_kwh" numeric(12,3) NULL,
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("owner_id", "month"),
  CONSTRAINT "sp_targets_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_targets_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_targets_month_check" CHECK (month = (date_trunc('month'::text, (month)::timestamp without time zone))::date),
  CONSTRAINT "sp_targets_kwh_target_check" CHECK (kwh_target >= (0)::numeric),
  CONSTRAINT "sp_targets_revenue_target_check" CHECK (revenue_target >= (0)::numeric),
  CONSTRAINT "sp_targets_split_check" CHECK (((lfp_kwh IS NULL) = (nmc_kwh IS NULL)) AND ((lfp_kwh IS NULL) OR ((lfp_kwh >= (0)::numeric) AND (nmc_kwh >= (0)::numeric) AND ((lfp_kwh + nmc_kwh) = kwh_target))))
);
COMMENT ON TABLE "sp_targets" IS 'A salesperson''s target for a month (first day): kWh and revenue before GST, optional LFP / NMC kWh split adding up to the kWh target. Set by the admin; the salesperson sees their own (KAN-145).';
ALTER TABLE "sp_targets" ENABLE ROW LEVEL SECURITY;

-- create "sp_target_history" table
CREATE TABLE "sp_target_history" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "owner_id" uuid NOT NULL,
  "month" date NOT NULL,
  "old_kwh" numeric(12,3) NULL,
  "new_kwh" numeric(12,3) NULL,
  "old_revenue" numeric(14,2) NULL,
  "new_revenue" numeric(14,2) NULL,
  "old_lfp_kwh" numeric(12,3) NULL,
  "new_lfp_kwh" numeric(12,3) NULL,
  "old_nmc_kwh" numeric(12,3) NULL,
  "new_nmc_kwh" numeric(12,3) NULL,
  "changed_by" uuid NULL,
  "changed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_target_history_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_target_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
CREATE INDEX "sp_target_history_owner_id_month_idx" ON "sp_target_history" ("owner_id", "month");
COMMENT ON TABLE "sp_target_history" IS 'Every change of a monthly target (null = not set / removed), written by a trigger, add-only (KAN-145).';
ALTER TABLE "sp_target_history" ENABLE ROW LEVEL SECURITY;

-- create "sp_targets_stamp" function: only for a salesperson; who and when
CREATE FUNCTION "sp_targets_stamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT sp_is_salesperson(NEW.owner_id) THEN
    RAISE EXCEPTION 'A target can only be set for a salesperson (Sales role or admin).' USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := timezone('utc'::text, now());
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;
CREATE TRIGGER "sp_targets_stamp" BEFORE INSERT OR UPDATE ON "sp_targets" FOR EACH ROW EXECUTE FUNCTION "sp_targets_stamp"();

-- create "sp_targets_log" function
CREATE FUNCTION "sp_targets_log" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO sp_target_history (owner_id, month, new_kwh, new_revenue, new_lfp_kwh, new_nmc_kwh, changed_by)
    VALUES (NEW.owner_id, NEW.month, NEW.kwh_target, NEW.revenue_target, NEW.lfp_kwh, NEW.nmc_kwh, auth.uid());
  ELSIF TG_OP = 'UPDATE' THEN
    IF (NEW.kwh_target, NEW.revenue_target, NEW.lfp_kwh, NEW.nmc_kwh) IS DISTINCT FROM (OLD.kwh_target, OLD.revenue_target, OLD.lfp_kwh, OLD.nmc_kwh) THEN
      INSERT INTO sp_target_history (owner_id, month, old_kwh, new_kwh, old_revenue, new_revenue, old_lfp_kwh, new_lfp_kwh, old_nmc_kwh, new_nmc_kwh, changed_by)
      VALUES (NEW.owner_id, NEW.month, OLD.kwh_target, NEW.kwh_target, OLD.revenue_target, NEW.revenue_target, OLD.lfp_kwh, NEW.lfp_kwh, OLD.nmc_kwh, NEW.nmc_kwh, auth.uid());
    END IF;
  ELSE
    INSERT INTO sp_target_history (owner_id, month, old_kwh, old_revenue, old_lfp_kwh, old_nmc_kwh, changed_by)
    VALUES (OLD.owner_id, OLD.month, OLD.kwh_target, OLD.revenue_target, OLD.lfp_kwh, OLD.nmc_kwh, auth.uid());
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER "sp_targets_log" AFTER INSERT OR UPDATE OR DELETE ON "sp_targets" FOR EACH ROW EXECUTE FUNCTION "sp_targets_log"();

CREATE POLICY "Own targets readable" ON "sp_targets" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR is_current_user_admin());
CREATE POLICY "Targets managed by admin" ON "sp_targets" AS PERMISSIVE FOR ALL TO PUBLIC USING (is_current_user_admin()) WITH CHECK (is_current_user_admin());
CREATE POLICY "Own target history readable" ON "sp_target_history" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((owner_id = auth.uid()) OR is_current_user_admin());

-- create "sp_orders" table
CREATE TABLE "sp_orders" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "lead_id" uuid NOT NULL,
  "owner_id" uuid NOT NULL,
  "order_date" date NOT NULL,
  "value_excl_gst" numeric(14,2) NOT NULL,
  "list_value" numeric(14,2) NULL,
  "kwh" numeric(14,5) NOT NULL,
  "is_repeat" boolean NOT NULL DEFAULT false,
  "note" text NULL,
  "delivered_on" date NULL,
  "paid_on" date NULL,
  "validation" text NOT NULL DEFAULT 'pending',
  "validation_note" text NULL,
  "validated_by" uuid NULL,
  "validated_at" timestamptz NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_orders_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "sp_leads" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_orders_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_orders_validated_by_fkey" FOREIGN KEY ("validated_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_orders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_orders_value_excl_gst_check" CHECK (value_excl_gst > (0)::numeric),
  CONSTRAINT "sp_orders_kwh_check" CHECK (kwh > (0)::numeric),
  CONSTRAINT "sp_orders_note_check" CHECK (length(note) <= 500),
  CONSTRAINT "sp_orders_validation_check" CHECK (validation = ANY (ARRAY['pending'::text, 'validated'::text, 'discuss'::text])),
  CONSTRAINT "sp_orders_validation_note_check" CHECK (((validation <> 'discuss'::text) OR ((validation_note IS NOT NULL) AND (length(btrim(validation_note)) >= 1))) AND ((validation_note IS NULL) OR (length(validation_note) <= 500))),
  CONSTRAINT "sp_orders_dates_check" CHECK (((delivered_on IS NULL) OR (delivered_on >= order_date)) AND ((paid_on IS NULL) OR (paid_on >= order_date)))
);
CREATE INDEX "sp_orders_lead_id_idx" ON "sp_orders" ("lead_id");
CREATE INDEX "sp_orders_owner_id_order_date_idx" ON "sp_orders" ("owner_id", "order_date");
CREATE INDEX "sp_orders_validation_idx" ON "sp_orders" ("validation");
COMMENT ON TABLE "sp_orders" IS 'An order won on a lead: owner = the lead''s salesperson when placed (gets the credit), order value before GST as agreed (never blocked), price-list value and kWh worked out when placed, repeat when the lead had an earlier order; delivered and paid dates; the admin validates the value afterwards (pending / validated / discuss with a note) (KAN-145).';
ALTER TABLE "sp_orders" ENABLE ROW LEVEL SECURITY;

-- create "sp_order_lines" table
CREATE TABLE "sp_order_lines" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "order_id" uuid NOT NULL,
  "pack_id" uuid NOT NULL,
  "chemistry" text NOT NULL,
  "voltage_v" numeric(6,1) NOT NULL,
  "capacity_ah" numeric(7,1) NOT NULL,
  "quantity" integer NOT NULL,
  "list_unit_price" numeric(14,2) NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_order_lines_order_id_pack_id_key" UNIQUE ("order_id", "pack_id"),
  CONSTRAINT "sp_order_lines_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "sp_orders" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_order_lines_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_order_lines_chemistry_check" CHECK (chemistry = ANY (ARRAY['LFP'::text, 'NMC'::text])),
  CONSTRAINT "sp_order_lines_quantity_check" CHECK ((quantity >= 1) AND (quantity <= 1000000))
);
CREATE INDEX "sp_order_lines_pack_id_idx" ON "sp_order_lines" ("pack_id");
COMMENT ON TABLE "sp_order_lines" IS 'Packs on an order with their chemistry, V and Ah as they were and the price-list price of one pack before GST when placed (null = no price per Wh then). Written only by sp_place_order (KAN-145).';
ALTER TABLE "sp_order_lines" ENABLE ROW LEVEL SECURITY;

-- create "sp_orders_guard" function: what may change after an order is placed
CREATE FUNCTION "sp_orders_guard" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.lead_id, NEW.owner_id, NEW.list_value, NEW.kwh, NEW.is_repeat, NEW.created_by, NEW.created_at)
     IS DISTINCT FROM (OLD.lead_id, OLD.owner_id, OLD.list_value, OLD.kwh, OLD.is_repeat, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'The lead, salesperson, packs and kWh of an order cannot be changed. Delete the order and place it again.' USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.validation, NEW.validation_note) IS DISTINCT FROM (OLD.validation, OLD.validation_note) THEN
    IF NOT is_current_user_admin() THEN
      RAISE EXCEPTION 'Only the admin validates an order value.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.validated_by := CASE WHEN NEW.validation = 'pending' THEN NULL ELSE auth.uid() END;
    NEW.validated_at := CASE WHEN NEW.validation = 'pending' THEN NULL ELSE timezone('utc'::text, now()) END;
  ELSIF NEW.value_excl_gst IS DISTINCT FROM OLD.value_excl_gst AND NOT is_current_user_admin() THEN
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
CREATE TRIGGER "sp_orders_guard" BEFORE UPDATE ON "sp_orders" FOR EACH ROW EXECUTE FUNCTION "sp_orders_guard"();

CREATE POLICY "Orders of own leads readable" ON "sp_orders" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_lead_owner_ok(owner_id) OR (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_orders.lead_id)));
CREATE POLICY "Orders of own leads updated" ON "sp_orders" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (sp_lead_owner_ok(owner_id) OR (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_orders.lead_id))) WITH CHECK (sp_lead_owner_ok(owner_id) OR (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_orders.lead_id)));
CREATE POLICY "Orders deleted while pending" ON "sp_orders" AS PERMISSIVE FOR DELETE TO PUBLIC USING (is_current_user_admin() OR (sp_lead_owner_ok(owner_id) AND (validation = 'pending'::text)));
CREATE POLICY "Order lines readable" ON "sp_order_lines" AS PERMISSIVE FOR SELECT TO PUBLIC USING (EXISTS (SELECT 1 FROM sp_orders o WHERE o.id = sp_order_lines.order_id));

-- create "sp_place_order" function: order + lines in one go; price-list value and kWh worked out here
CREATE FUNCTION "sp_place_order" ("p_lead_id" uuid, "p_order_date" date, "p_value" numeric, "p_note" text, "p_lines" jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_lead sp_leads%ROWTYPE;
  v_order uuid;
  v_line jsonb;
  v_pack sp_packs%ROWTYPE;
  v_qty integer;
  v_rate numeric;
  v_kwh numeric := 0;
  v_list numeric := 0;
  v_unpriced boolean := false;
  v_seen uuid[] := '{}';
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
  IF p_order_date IS NULL OR p_order_date > (timezone('Asia/Kolkata'::text, now()))::date + 1 THEN
    RAISE EXCEPTION 'The order date cannot be in the future.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Add at least one battery to the order.' USING ERRCODE = 'check_violation';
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
    SELECT rate_per_wh INTO v_rate FROM sp_rates WHERE chemistry = v_pack.chemistry;
    v_kwh := v_kwh + v_pack.voltage_v * v_pack.capacity_ah * v_qty / 1000;
    IF v_rate IS NULL THEN
      v_unpriced := true;
    ELSE
      v_list := v_list + round(v_pack.voltage_v * v_pack.capacity_ah * v_rate, 2) * v_qty;
    END IF;
  END LOOP;

  INSERT INTO sp_orders (lead_id, owner_id, order_date, value_excl_gst, list_value, kwh, is_repeat, note)
  VALUES (p_lead_id, v_lead.owner_id, p_order_date, round(p_value, 2), CASE WHEN v_unpriced THEN NULL ELSE v_list END, v_kwh,
          EXISTS (SELECT 1 FROM sp_orders o WHERE o.lead_id = p_lead_id),
          NULLIF(btrim(p_note), ''))
  RETURNING id INTO v_order;

  INSERT INTO sp_order_lines (order_id, pack_id, chemistry, voltage_v, capacity_ah, quantity, list_unit_price)
  SELECT v_order, p.id, p.chemistry, p.voltage_v, p.capacity_ah, (l->>'quantity')::integer,
         CASE WHEN r.rate_per_wh IS NULL THEN NULL ELSE round(p.voltage_v * p.capacity_ah * r.rate_per_wh, 2) END
    FROM jsonb_array_elements(p_lines) l
    JOIN sp_packs p ON p.id = (l->>'pack_id')::uuid
    LEFT JOIN sp_rates r ON r.chemistry = p.chemistry;

  IF v_lead.stage IS DISTINCT FROM 'customer' THEN
    UPDATE sp_leads SET stage = 'customer' WHERE id = p_lead_id;
  END IF;
  RETURN v_order;
END;
$$;

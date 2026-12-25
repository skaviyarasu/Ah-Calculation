-- KAN-231: tactical production tracking (PR-MFG-01). The production admin opens work orders (customer or stock,
-- promised delivery date, batteries from the pack list); each battery is a pack that moves through the line stages
-- (assembly and balancing, spot welding, BMS installation, ageing test, packing and stickering). The team starts and
-- finishes each pack at each stage, so the app shows working and waiting time per stage, the bottleneck and whether
-- each work order will meet its promised date. A pack that fails ageing goes to dismantling and gets a replacement.
-- Flow and time only; checks, readings, photos, serials and certificates stay with the full build (KAN-175).
-- New resource "production": record_production, admin_production; new role "production".

-- create "mf_can" function
CREATE FUNCTION "mf_can" ("p_permission" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT is_current_user_admin() OR current_user_has_any_permission(p_permission, 'production') OR (p_permission = 'record_production' AND current_user_has_any_permission('admin_production', 'production')); $$;
-- set comment to function: "mf_can"
COMMENT ON FUNCTION "mf_can" IS 'KAN-231: Administrator, or a role with the permission on resource production; admin_production also counts as record_production.';

-- create "mf_stages" table
CREATE TABLE "mf_stages" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "code" text NOT NULL,
  "name" text NOT NULL,
  "seq" integer NOT NULL,
  "on_line" boolean NOT NULL DEFAULT true,
  "budget_minutes" integer NULL,
  "parallel" integer NOT NULL DEFAULT 1,
  PRIMARY KEY ("id"),
  CONSTRAINT "mf_stages_code_key" UNIQUE ("code"),
  CONSTRAINT "mf_stages_code_check" CHECK (code = ANY (ARRAY['assembly'::text, 'welding'::text, 'bms'::text, 'ageing'::text, 'packing'::text, 'dismantling'::text])),
  CONSTRAINT "mf_stages_name_check" CHECK ((length(btrim(name)) >= 1) AND (length(name) <= 60)),
  CONSTRAINT "mf_stages_budget_minutes_check" CHECK ((budget_minutes > 0) AND (budget_minutes <= 10080)),
  CONSTRAINT "mf_stages_parallel_check" CHECK ((parallel >= 1) AND (parallel <= 50))
);
-- set comment to table: "mf_stages"
COMMENT ON TABLE "mf_stages" IS 'Pack line stages of PR-MFG-01 in order (seq): assembly and balancing, spot welding, BMS installation, ageing test, packing and stickering; dismantling is off the line (failed packs). Stage time budget in working minutes and people or machines working in parallel, set by the production admin (KAN-231).';
-- enable row-level security for "mf_stages" table
ALTER TABLE "mf_stages" ENABLE ROW LEVEL SECURITY;

-- create "mf_work_orders" table
CREATE TABLE "mf_work_orders" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "number" text NOT NULL,
  "kind" text NOT NULL,
  "customer_name" text NULL,
  "customer_phone" text NULL,
  "promised_on" date NOT NULL,
  "original_promised_on" date NOT NULL,
  "note" text NULL,
  "status" text NOT NULL DEFAULT 'open',
  "cancel_reason" text NULL,
  "brand" text NOT NULL DEFAULT 'Genie',
  "selling_entity" text NOT NULL DEFAULT 'Duriyam',
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "done_at" timestamptz NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "mf_work_orders_number_key" UNIQUE ("number"),
  CONSTRAINT "mf_work_orders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mf_work_orders_kind_check" CHECK (kind = ANY (ARRAY['customer'::text, 'stock'::text])),
  CONSTRAINT "mf_work_orders_customer_name_check" CHECK ((length(btrim(customer_name)) >= 1) AND (length(customer_name) <= 120)),
  CONSTRAINT "mf_work_orders_customer_check" CHECK ((kind <> 'customer'::text) OR (customer_name IS NOT NULL)),
  CONSTRAINT "mf_work_orders_customer_phone_check" CHECK (customer_phone ~ '^\+?[0-9]{7,15}$'::text),
  CONSTRAINT "mf_work_orders_note_check" CHECK (length(note) <= 1000),
  CONSTRAINT "mf_work_orders_status_check" CHECK (status = ANY (ARRAY['open'::text, 'done'::text, 'cancelled'::text])),
  CONSTRAINT "mf_work_orders_cancel_check" CHECK ((status = 'cancelled'::text) = (cancel_reason IS NOT NULL)),
  CONSTRAINT "mf_work_orders_cancel_reason_check" CHECK ((length(btrim(cancel_reason)) >= 1) AND (length(cancel_reason) <= 500)),
  CONSTRAINT "mf_work_orders_done_check" CHECK ((status = 'done'::text) = (done_at IS NOT NULL))
);
-- set comment to table: "mf_work_orders"
COMMENT ON TABLE "mf_work_orders" IS 'Production work orders: customer (name, phone) or stock, promised delivery date (original_promised_on kept for on-time), note; one pack per battery on its lines. Number WO-YYYY-NNNN. Open, done (every pack packed) or cancelled with a reason (KAN-231).';
-- enable row-level security for "mf_work_orders" table
ALTER TABLE "mf_work_orders" ENABLE ROW LEVEL SECURITY;

-- create "mf_work_order_lines" table
CREATE TABLE "mf_work_order_lines" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "work_order_id" uuid NOT NULL,
  "pack_model_id" uuid NOT NULL,
  "chemistry" text NOT NULL,
  "voltage_v" numeric(6,1) NOT NULL,
  "capacity_ah" numeric(7,1) NOT NULL,
  "quantity" integer NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "mf_work_order_lines_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "mf_work_orders" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_work_order_lines_pack_model_id_fkey" FOREIGN KEY ("pack_model_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_work_order_lines_quantity_check" CHECK ((quantity >= 1) AND (quantity <= 500))
);
-- create index "mf_work_order_lines_work_order_id_idx" to table: "mf_work_order_lines"
CREATE INDEX "mf_work_order_lines_work_order_id_idx" ON "mf_work_order_lines" ("work_order_id");
-- set comment to table: "mf_work_order_lines"
COMMENT ON TABLE "mf_work_order_lines" IS 'Batteries of a work order: pack model from the pack list (chemistry, V, Ah copied) and quantity (KAN-231).';
-- enable row-level security for "mf_work_order_lines" table
ALTER TABLE "mf_work_order_lines" ENABLE ROW LEVEL SECURITY;

-- create "mf_packs" table
CREATE TABLE "mf_packs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "number" text NOT NULL,
  "work_order_id" uuid NOT NULL,
  "line_id" uuid NOT NULL,
  "stage_id" uuid NULL,
  "status" text NOT NULL DEFAULT 'in_line',
  "kwh" numeric(10,3) NOT NULL,
  "replaces_pack_id" uuid NULL,
  "failed_reason" text NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "done_at" timestamptz NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "mf_packs_number_key" UNIQUE ("number"),
  CONSTRAINT "mf_packs_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "mf_work_orders" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_packs_line_id_fkey" FOREIGN KEY ("line_id") REFERENCES "mf_work_order_lines" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_packs_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "mf_stages" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_packs_replaces_pack_id_fkey" FOREIGN KEY ("replaces_pack_id") REFERENCES "mf_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_packs_status_check" CHECK (status = ANY (ARRAY['in_line'::text, 'dismantling'::text, 'dismantled'::text, 'done'::text, 'cancelled'::text])),
  CONSTRAINT "mf_packs_stage_check" CHECK ((status = ANY (ARRAY['in_line'::text, 'dismantling'::text])) = (stage_id IS NOT NULL)),
  CONSTRAINT "mf_packs_done_check" CHECK ((status = 'done'::text) = (done_at IS NOT NULL)),
  CONSTRAINT "mf_packs_kwh_check" CHECK (kwh > (0)::numeric),
  CONSTRAINT "mf_packs_failed_reason_check" CHECK ((length(btrim(failed_reason)) >= 1) AND (length(failed_reason) <= 500))
);
-- create index "mf_packs_work_order_id_idx" to table: "mf_packs"
CREATE INDEX "mf_packs_work_order_id_idx" ON "mf_packs" ("work_order_id");
-- create index "mf_packs_stage_id_idx" to table: "mf_packs"
CREATE INDEX "mf_packs_stage_id_idx" ON "mf_packs" ("stage_id");
-- set comment to table: "mf_packs"
COMMENT ON TABLE "mf_packs" IS 'One pack (job card) per battery of a work order, number = work order number + 2-digit pack number; stage it waits at or works at; in line, dismantling (failed ageing, replaced by a new pack), dismantled, done (packed) or cancelled (KAN-231).';
-- enable row-level security for "mf_packs" table
ALTER TABLE "mf_packs" ENABLE ROW LEVEL SECURITY;

-- create "mf_stage_logs" table
CREATE TABLE "mf_stage_logs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "pack_id" uuid NOT NULL,
  "stage_id" uuid NOT NULL,
  "started_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "started_by" uuid NULL DEFAULT auth.uid(),
  "ended_at" timestamptz NULL,
  "ended_by" uuid NULL,
  "note" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "mf_stage_logs_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "mf_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_stage_logs_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "mf_stages" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_stage_logs_started_by_fkey" FOREIGN KEY ("started_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mf_stage_logs_ended_by_fkey" FOREIGN KEY ("ended_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mf_stage_logs_times_check" CHECK ((ended_at IS NULL) OR (ended_at >= started_at)),
  CONSTRAINT "mf_stage_logs_note_check" CHECK (length(note) <= 500)
);
-- create index "mf_stage_logs_one_running_idx" to table: "mf_stage_logs"
CREATE UNIQUE INDEX "mf_stage_logs_one_running_idx" ON "mf_stage_logs" ("pack_id") WHERE (ended_at IS NULL);
-- create index "mf_stage_logs_pack_id_idx" to table: "mf_stage_logs"
CREATE INDEX "mf_stage_logs_pack_id_idx" ON "mf_stage_logs" ("pack_id");
-- create index "mf_stage_logs_stage_id_started_at_idx" to table: "mf_stage_logs"
CREATE INDEX "mf_stage_logs_stage_id_started_at_idx" ON "mf_stage_logs" ("stage_id", "started_at");
-- set comment to table: "mf_stage_logs"
COMMENT ON TABLE "mf_stage_logs" IS 'Start and finish of each pack at each stage, who started and finished it; one running stage per pack. Working time = finish - start, waiting = previous finish to this start (KAN-231).';
-- enable row-level security for "mf_stage_logs" table
ALTER TABLE "mf_stage_logs" ENABLE ROW LEVEL SECURITY;

-- create policy "Production stages readable"
CREATE POLICY "Production stages readable" ON "mf_stages" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('record_production'::text));

-- create policy "Production work orders readable"
CREATE POLICY "Production work orders readable" ON "mf_work_orders" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('record_production'::text));

-- create policy "Production work order lines readable"
CREATE POLICY "Production work order lines readable" ON "mf_work_order_lines" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('record_production'::text));

-- create policy "Production packs readable"
CREATE POLICY "Production packs readable" ON "mf_packs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('record_production'::text));

-- create policy "Production stage logs readable"
CREATE POLICY "Production stage logs readable" ON "mf_stage_logs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('record_production'::text));

-- create policy "Production stages managed"
CREATE POLICY "Production stages managed" ON "mf_stages" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (mf_can('admin_production'::text)) WITH CHECK (mf_can('admin_production'::text));

-- create policy "Shop calendars readable by production"
CREATE POLICY "Shop calendars readable by production" ON "vs_shop_calendars" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('record_production'::text));

-- create policy "Shop hours readable by production"
CREATE POLICY "Shop hours readable by production" ON "vs_shop_hours" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('record_production'::text));

-- create policy "Shop holidays readable by production"
CREATE POLICY "Shop holidays readable by production" ON "vs_shop_holidays" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('record_production'::text));

-- create policy "Price packs readable by production"
CREATE POLICY "Price packs readable by production" ON "sp_packs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('record_production'::text));

-- create "mf_next_stage" function
CREATE FUNCTION "mf_next_stage" ("p_stage" uuid) RETURNS uuid LANGUAGE sql STABLE SET "search_path" = public AS $$ SELECT n.id FROM mf_stages s JOIN mf_stages n ON n.on_line AND n.seq > s.seq WHERE s.id = p_stage AND s.on_line ORDER BY n.seq LIMIT 1; $$;
-- set comment to function: "mf_next_stage"
COMMENT ON FUNCTION "mf_next_stage" IS 'KAN-231: the next line stage after a stage; null after the last stage (packing) or for dismantling.';

-- create "mf_pack_number" function
CREATE FUNCTION "mf_pack_number" ("p_work_order" uuid) RETURNS text LANGUAGE sql STABLE SET "search_path" = public AS $$ SELECT w.number || '-' || CASE WHEN n < 10 THEN '0' || n::text ELSE n::text END FROM mf_work_orders w, LATERAL (SELECT count(*) + 1 AS n FROM mf_packs p WHERE p.work_order_id = w.id) c WHERE w.id = p_work_order; $$;
-- set comment to function: "mf_pack_number"
COMMENT ON FUNCTION "mf_pack_number" IS 'KAN-231: number for the next pack of a work order, WO-YYYY-NNNN-01, -02 ... (the caller holds the work order row lock).';

-- create "mf_create_work_order" function
CREATE FUNCTION "mf_create_work_order" ("p_kind" text, "p_customer" text, "p_phone" text, "p_promised" date, "p_note" text, "p_lines" jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_year text := to_char(timezone('Asia/Kolkata', now()), 'YYYY');
  v_n integer;
  v_id uuid;
  v_first uuid;
  v_line jsonb;
  v_model sp_packs%ROWTYPE;
  v_qty integer;
  v_line_id uuid;
BEGIN
  IF NOT mf_can('admin_production') THEN
    RAISE EXCEPTION 'Only the production admin creates work orders.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Add at least one battery.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_promised IS NULL OR p_promised < (timezone('Asia/Kolkata', now()))::date THEN
    RAISE EXCEPTION 'The promised date cannot be in the past.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT id INTO v_first FROM mf_stages WHERE on_line ORDER BY seq LIMIT 1;
  PERFORM pg_advisory_xact_lock(hashtext('mf_work_order_number'));
  SELECT COALESCE(max(substring(number FROM 9)::integer), 0) + 1 INTO v_n FROM mf_work_orders WHERE number LIKE 'WO-' || v_year || '-%';
  INSERT INTO mf_work_orders (number, kind, customer_name, customer_phone, promised_on, original_promised_on, note)
  VALUES ('WO-' || v_year || '-' || lpad(v_n::text, GREATEST(4, length(v_n::text)), '0'), p_kind, NULLIF(btrim(p_customer), ''),
          NULLIF(regexp_replace(COALESCE(p_phone, ''), '[\s-]', '', 'g'), ''), p_promised, p_promised, NULLIF(btrim(p_note), ''))
  RETURNING id INTO v_id;
  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    SELECT * INTO v_model FROM sp_packs WHERE id = (v_line->>'pack_model_id')::uuid AND active;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose each battery from the pack list.' USING ERRCODE = 'check_violation';
    END IF;
    v_qty := (v_line->>'quantity')::integer;
    INSERT INTO mf_work_order_lines (work_order_id, pack_model_id, chemistry, voltage_v, capacity_ah, quantity)
    VALUES (v_id, v_model.id, v_model.chemistry, v_model.voltage_v, v_model.capacity_ah, v_qty)
    RETURNING id INTO v_line_id;
    FOR i IN 1..v_qty LOOP
      INSERT INTO mf_packs (number, work_order_id, line_id, stage_id, kwh)
      VALUES (mf_pack_number(v_id), v_id, v_line_id, v_first, round(v_model.voltage_v * v_model.capacity_ah / 1000, 3));
    END LOOP;
  END LOOP;
  IF (SELECT count(*) FROM mf_packs WHERE work_order_id = v_id) > 500 THEN
    RAISE EXCEPTION 'A work order holds at most 500 batteries.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN v_id;
END;
$$;
-- set comment to function: "mf_create_work_order"
COMMENT ON FUNCTION "mf_create_work_order" IS 'KAN-231 production admin: new work order (customer or stock, promised date, lines [{pack_model_id, quantity}] from the pack list); one pack per battery released to the first line stage.';

-- create "mf_update_work_order" function
CREATE FUNCTION "mf_update_work_order" ("p_work_order" uuid, "p_customer" text, "p_phone" text, "p_promised" date, "p_note" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT mf_can('admin_production') THEN
    RAISE EXCEPTION 'Only the production admin changes work orders.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_promised IS NULL THEN
    RAISE EXCEPTION 'Give the promised date.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE mf_work_orders
     SET customer_name = NULLIF(btrim(p_customer), ''),
         customer_phone = NULLIF(regexp_replace(COALESCE(p_phone, ''), '[\s-]', '', 'g'), ''),
         promised_on = p_promised,
         note = NULLIF(btrim(p_note), ''),
         updated_at = timezone('utc'::text, now())
   WHERE id = p_work_order AND status = 'open';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only an open work order can be changed.' USING ERRCODE = 'check_violation';
  END IF;
END;
$$;
-- set comment to function: "mf_update_work_order"
COMMENT ON FUNCTION "mf_update_work_order" IS 'KAN-231 production admin: change customer, phone, promised date or note of an open work order; the original promised date stays for on-time.';

-- create "mf_start_stage" function
CREATE FUNCTION "mf_start_stage" ("p_pack" uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_pack mf_packs%ROWTYPE;
  v_log uuid;
BEGIN
  IF NOT mf_can('record_production') THEN
    RAISE EXCEPTION 'Only the production team records stages.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_pack FROM mf_packs WHERE id = p_pack FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pack not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_pack.status NOT IN ('in_line', 'dismantling') THEN
    RAISE EXCEPTION 'This pack is no longer on the line.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM mf_stage_logs WHERE pack_id = p_pack AND ended_at IS NULL) THEN
    RAISE EXCEPTION 'This pack is already started at its stage.' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO mf_stage_logs (pack_id, stage_id) VALUES (p_pack, v_pack.stage_id) RETURNING id INTO v_log;
  RETURN v_log;
END;
$$;
-- set comment to function: "mf_start_stage"
COMMENT ON FUNCTION "mf_start_stage" IS 'KAN-231 production team: start the pack at the stage it waits at.';

-- create "mf_finish_stage" function
CREATE FUNCTION "mf_finish_stage" ("p_pack" uuid, "p_note" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_pack mf_packs%ROWTYPE;
  v_next uuid;
  v_now timestamptz := timezone('utc'::text, now());
BEGIN
  IF NOT mf_can('record_production') THEN
    RAISE EXCEPTION 'Only the production team records stages.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_pack FROM mf_packs WHERE id = p_pack FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pack not found.' USING ERRCODE = 'no_data_found';
  END IF;
  UPDATE mf_stage_logs SET ended_at = v_now, ended_by = auth.uid(), note = NULLIF(btrim(p_note), '')
   WHERE pack_id = p_pack AND ended_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Start the stage first.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_pack.status = 'dismantling' THEN
    UPDATE mf_packs SET status = 'dismantled', stage_id = NULL, updated_at = v_now WHERE id = p_pack;
    RETURN;
  END IF;
  v_next := mf_next_stage(v_pack.stage_id);
  IF v_next IS NOT NULL THEN
    UPDATE mf_packs SET stage_id = v_next, updated_at = v_now WHERE id = p_pack;
    RETURN;
  END IF;
  UPDATE mf_packs SET status = 'done', stage_id = NULL, done_at = v_now, updated_at = v_now WHERE id = p_pack;
  UPDATE mf_work_orders SET status = 'done', done_at = v_now, updated_at = v_now
   WHERE id = v_pack.work_order_id AND status = 'open'
     AND NOT EXISTS (SELECT 1 FROM mf_packs WHERE work_order_id = v_pack.work_order_id AND status = 'in_line');
END;
$$;
-- set comment to function: "mf_finish_stage"
COMMENT ON FUNCTION "mf_finish_stage" IS 'KAN-231 production team: finish the running stage; the pack moves to the next stage, after packing it is done (the work order is done when no pack is left on the line); a dismantling pack becomes dismantled.';

-- create "mf_fail_ageing" function
CREATE FUNCTION "mf_fail_ageing" ("p_pack" uuid, "p_reason" text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_pack mf_packs%ROWTYPE;
  v_now timestamptz := timezone('utc'::text, now());
  v_new uuid;
BEGIN
  IF NOT mf_can('record_production') THEN
    RAISE EXCEPTION 'Only the production team records stages.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Say why the pack failed (for example the Ah measured).' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM 1 FROM mf_work_orders w JOIN mf_packs p ON p.work_order_id = w.id WHERE p.id = p_pack FOR UPDATE OF w;
  SELECT * INTO v_pack FROM mf_packs WHERE id = p_pack FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pack not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_pack.status <> 'in_line' OR NOT EXISTS (SELECT 1 FROM mf_stages WHERE id = v_pack.stage_id AND code = 'ageing') THEN
    RAISE EXCEPTION 'Only a pack in the ageing test can fail it.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE mf_stage_logs SET ended_at = v_now, ended_by = auth.uid(), note = left('Failed: ' || btrim(p_reason), 500)
   WHERE pack_id = p_pack AND ended_at IS NULL;
  UPDATE mf_packs SET status = 'dismantling', stage_id = (SELECT id FROM mf_stages WHERE code = 'dismantling'),
         failed_reason = btrim(p_reason), updated_at = v_now
   WHERE id = p_pack;
  INSERT INTO mf_packs (number, work_order_id, line_id, stage_id, kwh, replaces_pack_id)
  VALUES (mf_pack_number(v_pack.work_order_id), v_pack.work_order_id, v_pack.line_id,
          (SELECT id FROM mf_stages WHERE on_line ORDER BY seq LIMIT 1), v_pack.kwh, p_pack)
  RETURNING id INTO v_new;
  RETURN v_new;
END;
$$;
-- set comment to function: "mf_fail_ageing"
COMMENT ON FUNCTION "mf_fail_ageing" IS 'KAN-231 production team: a pack below the pass mark in the ageing test goes to dismantling with the reason, and the work order gets a replacement pack at the first stage (BR-LVL-004).';

-- create "mf_cancel_work_order" function
CREATE FUNCTION "mf_cancel_work_order" ("p_work_order" uuid, "p_reason" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_now timestamptz := timezone('utc'::text, now());
BEGIN
  IF NOT mf_can('admin_production') THEN
    RAISE EXCEPTION 'Only the production admin cancels work orders.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Say why the work order is cancelled.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE mf_work_orders SET status = 'cancelled', cancel_reason = btrim(p_reason), updated_at = v_now
   WHERE id = p_work_order AND status = 'open';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only an open work order can be cancelled.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE mf_stage_logs l SET ended_at = v_now, ended_by = auth.uid(), note = 'Work order cancelled'
    FROM mf_packs p
   WHERE l.pack_id = p.id AND p.work_order_id = p_work_order AND p.status = 'in_line' AND l.ended_at IS NULL;
  UPDATE mf_packs SET status = 'cancelled', stage_id = NULL, updated_at = v_now
   WHERE work_order_id = p_work_order AND status = 'in_line';
END;
$$;
-- set comment to function: "mf_cancel_work_order"
COMMENT ON FUNCTION "mf_cancel_work_order" IS 'KAN-231 production admin: cancel an open work order with a reason; its packs on the line are taken off (packs being dismantled stay).';

-- create "mf_correct_log" function
CREATE FUNCTION "mf_correct_log" ("p_log" uuid, "p_started" timestamptz, "p_ended" timestamptz) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_log mf_stage_logs%ROWTYPE;
BEGIN
  IF NOT mf_can('admin_production') THEN
    RAISE EXCEPTION 'Only the production admin corrects stage times.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_log FROM mf_stage_logs WHERE id = p_log FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stage time not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF p_started IS NULL OR p_started > now() OR p_ended > now() THEN
    RAISE EXCEPTION 'Times cannot be in the future.' USING ERRCODE = 'check_violation';
  END IF;
  IF (v_log.ended_at IS NULL) <> (p_ended IS NULL) THEN
    RAISE EXCEPTION 'Finish a running stage on the line, not here.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_ended < p_started THEN
    RAISE EXCEPTION 'The finish must be after the start.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE mf_stage_logs SET started_at = p_started, ended_at = p_ended WHERE id = p_log;
END;
$$;
-- set comment to function: "mf_correct_log"
COMMENT ON FUNCTION "mf_correct_log" IS 'KAN-231 production admin: correct the start and finish of a stage time (a forgotten tap).';

-- create "mf_team_names" function
CREATE FUNCTION "mf_team_names" () RETURNS TABLE ("user_id" uuid, "name" text) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.id, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, u.id::text)
  FROM auth.users u
 WHERE mf_can('record_production') AND EXISTS (SELECT 1 FROM mf_stage_logs l WHERE l.started_by = u.id OR l.ended_by = u.id)
 ORDER BY 2;
$$;
-- set comment to function: "mf_team_names"
COMMENT ON FUNCTION "mf_team_names" IS 'KAN-231: names of the people who started or finished stages, for the production team.';

-- Signed-in users only (Atlas does not track GRANT / REVOKE here).
REVOKE ALL ON FUNCTION mf_can(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mf_can(text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mf_next_stage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mf_next_stage(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mf_pack_number(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mf_pack_number(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mf_create_work_order(text, text, text, date, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mf_create_work_order(text, text, text, date, text, jsonb) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mf_update_work_order(uuid, text, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mf_update_work_order(uuid, text, text, date, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mf_start_stage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mf_start_stage(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mf_finish_stage(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mf_finish_stage(uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mf_fail_ageing(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mf_fail_ageing(uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mf_cancel_work_order(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mf_cancel_work_order(uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mf_correct_log(uuid, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mf_correct_log(uuid, timestamptz, timestamptz) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mf_team_names() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mf_team_names() TO authenticated, service_role;

-- The pack line stages of PR-MFG-01 (budgets are set by the production admin from measured times).
INSERT INTO mf_stages (code, name, seq, on_line, parallel) VALUES
  ('assembly',    'Assembly and balancing', 10, true,  1),
  ('welding',     'Spot welding',           20, true,  1),
  ('bms',         'BMS installation',       30, true,  1),
  ('ageing',      'Ageing test',            40, true,  2),
  ('packing',     'Packing and stickering', 50, true,  1),
  ('dismantling', 'Dismantling',            90, false, 1)
ON CONFLICT (code) DO NOTHING;

-- The Production team role and the new permissions, so Admin Studio lists them.
INSERT INTO role_catalog (role, label, description)
VALUES ('production', 'Production team', 'Starts and finishes packs at each stage of the pack line and sees the line, work orders and bottleneck.')
ON CONFLICT (role) DO NOTHING;
INSERT INTO role_permissions (role, permission, resource, description)
SELECT v.role, v.permission, v.resource, v.description
  FROM (VALUES
    ('production', 'record_production', 'production', 'Start and finish packs at the line stages; see work orders and the bottleneck'),
    ('admin',      'record_production', 'production', 'Start and finish packs at the line stages; see work orders and the bottleneck'),
    ('admin',      'admin_production',  'production', 'Production admin: work orders and promised dates, stage time budgets, time corrections')
  ) AS v (role, permission, resource, description)
  JOIN role_catalog rc ON rc.role = v.role
ON CONFLICT (role, permission, resource) DO NOTHING;

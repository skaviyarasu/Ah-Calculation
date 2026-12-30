-- Supermarket, phase 1: battery stock before packing and finished. The planner loads the first count by hand; the pack
-- line refills it (triggers on mf_packs / mf_work_orders). Sales checks an order against it and blocks stock for 1 hour,
-- then confirms or releases. No new roles or permissions: sm_can builds on sp_can and mf_can.

-- create "sm_blocks" table
CREATE TABLE "sm_blocks" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "number" text NOT NULL,
  "customer_name" text NOT NULL,
  "note" text NULL,
  "status" text NOT NULL DEFAULT 'blocked',
  "expires_at" timestamptz NOT NULL,
  "blocked_by" uuid NOT NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "confirmed_at" timestamptz NULL,
  "ended_at" timestamptz NULL,
  "ended_by" uuid NULL,
  "end_reason" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "sm_blocks_number_key" UNIQUE ("number"),
  CONSTRAINT "sm_blocks_blocked_by_fkey" FOREIGN KEY ("blocked_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sm_blocks_ended_by_fkey" FOREIGN KEY ("ended_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sm_blocks_customer_name_check" CHECK ((length(btrim(customer_name)) >= 1) AND (length(customer_name) <= 120)),
  CONSTRAINT "sm_blocks_note_check" CHECK (length(note) <= 500),
  CONSTRAINT "sm_blocks_end_reason_check" CHECK (length(end_reason) <= 500),
  CONSTRAINT "sm_blocks_status_check" CHECK (status = ANY (ARRAY['blocked'::text, 'confirmed'::text, 'released'::text, 'dispatched'::text]))
);
-- create index "sm_blocks_status_idx" to table: "sm_blocks"
CREATE INDEX "sm_blocks_status_idx" ON "sm_blocks" ("status");
-- set comment to table: "sm_blocks"
COMMENT ON TABLE "sm_blocks" IS 'Supermarket: stock a salesperson holds for a dealer or customer. blocked = until expires_at (1 hour), then the stock is free again; confirmed = order confirmed, kept until dispatched or released. Number BL-YYYY-NNNN. Written only by the sm_ functions.';
-- enable row-level security for "sm_blocks" table
ALTER TABLE "sm_blocks" ENABLE ROW LEVEL SECURITY;

-- create "sm_block_lines" table
CREATE TABLE "sm_block_lines" (
  "block_id" uuid NOT NULL,
  "pack_model_id" uuid NOT NULL,
  "wanted" integer NOT NULL,
  "blocked" integer NOT NULL,
  PRIMARY KEY ("block_id", "pack_model_id"),
  CONSTRAINT "sm_block_lines_block_id_fkey" FOREIGN KEY ("block_id") REFERENCES "sm_blocks" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sm_block_lines_pack_model_id_fkey" FOREIGN KEY ("pack_model_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sm_block_lines_wanted_check" CHECK ((wanted >= 1) AND (wanted <= 500)),
  CONSTRAINT "sm_block_lines_blocked_check" CHECK ((blocked >= 0) AND (blocked <= wanted))
);
-- set comment to table: "sm_block_lines"
COMMENT ON TABLE "sm_block_lines" IS 'Batteries of a supermarket block: how many the order wants and how many were blocked; the difference is short and needs a work order.';
-- enable row-level security for "sm_block_lines" table
ALTER TABLE "sm_block_lines" ENABLE ROW LEVEL SECURITY;

-- create "sm_units" table
CREATE TABLE "sm_units" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "number" text NOT NULL,
  "serial" text NULL,
  "pack_model_id" uuid NOT NULL,
  "stage" text NOT NULL,
  "status" text NOT NULL DEFAULT 'in_stock',
  "mf_pack_id" uuid NULL,
  "reserved" boolean NOT NULL DEFAULT false,
  "block_id" uuid NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "packed_at" timestamptz NULL,
  "ended_at" timestamptz NULL,
  "ended_by" uuid NULL,
  "removed_reason" text NULL,
  "freed_by" uuid NULL,
  "freed_reason" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "sm_units_number_key" UNIQUE ("number"),
  CONSTRAINT "sm_units_mf_pack_id_key" UNIQUE ("mf_pack_id"),
  CONSTRAINT "sm_units_pack_model_id_fkey" FOREIGN KEY ("pack_model_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sm_units_mf_pack_id_fkey" FOREIGN KEY ("mf_pack_id") REFERENCES "mf_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sm_units_block_id_fkey" FOREIGN KEY ("block_id") REFERENCES "sm_blocks" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sm_units_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sm_units_ended_by_fkey" FOREIGN KEY ("ended_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sm_units_freed_by_fkey" FOREIGN KEY ("freed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sm_units_stage_check" CHECK (stage = ANY (ARRAY['before_packing'::text, 'finished'::text])),
  CONSTRAINT "sm_units_status_check" CHECK (status = ANY (ARRAY['in_stock'::text, 'dispatched'::text, 'removed'::text])),
  CONSTRAINT "sm_units_serial_check" CHECK ((length(btrim(serial)) >= 1) AND (length(serial) <= 60)),
  CONSTRAINT "sm_units_removed_check" CHECK ((status = 'removed'::text) = (removed_reason IS NOT NULL)),
  CONSTRAINT "sm_units_reason_check" CHECK ((length(removed_reason) <= 500) AND (length(freed_reason) <= 500)),
  CONSTRAINT "sm_units_one_hold_check" CHECK (NOT (reserved AND (block_id IS NOT NULL)))
);
-- create index "sm_units_stock_idx" to table: "sm_units"
CREATE INDEX "sm_units_stock_idx" ON "sm_units" ("pack_model_id", "stage") WHERE (status = 'in_stock'::text);
-- create index "sm_units_block_id_idx" to table: "sm_units"
CREATE INDEX "sm_units_block_id_idx" ON "sm_units" ("block_id");
-- create index "sm_units_serial_key" to table: "sm_units"
CREATE UNIQUE INDEX "sm_units_serial_key" ON "sm_units" ((upper(serial))) WHERE (status <> 'removed'::text);
-- set comment to table: "sm_units"
COMMENT ON TABLE "sm_units" IS 'Supermarket: one row per battery, before packing (passed the ageing test) or finished (packed). Loaded by hand (number SM-NNNNN, optional serial) or entered from the pack line (mf_pack_id, the pack number). reserved = made for the customer of its work order; block_id = held by a salesperson''s block. Written only by the sm_ functions.';
-- enable row-level security for "sm_units" table
ALTER TABLE "sm_units" ENABLE ROW LEVEL SECURITY;

-- create "sm_can" function
CREATE FUNCTION "sm_can" ("p_what" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT CASE p_what
  WHEN 'view' THEN sp_can('use_price_calculator') OR mf_can('view_production')
  WHEN 'block' THEN sp_can('use_price_calculator')
  WHEN 'lead' THEN sp_can('admin_sales')
  WHEN 'pack' THEN mf_can('record_production') OR mf_can('manage_work_orders')
  WHEN 'manage' THEN mf_can('manage_work_orders')
  ELSE false END;
$$;
-- set comment to function: "sm_can"
COMMENT ON FUNCTION "sm_can" IS 'Supermarket rights from the existing ones: view (sales and production), block (sales), lead (sales admin: every block, extend), pack (production team or planner), manage (production planner or admin: load, correct, dispatch).';

-- create "sm_stock" function
CREATE FUNCTION "sm_stock" () RETURNS TABLE ("pack_model_id" uuid, "stage" text, "free" bigint, "blocked" bigint, "reserved" bigint) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.pack_model_id, u.stage,
       count(*) FILTER (WHERE NOT u.reserved AND (b.id IS NULL OR (b.status = 'blocked' AND b.expires_at <= now()))),
       count(*) FILTER (WHERE b.status = 'blocked' AND b.expires_at > now()),
       count(*) FILTER (WHERE u.reserved OR b.status = 'confirmed')
  FROM sm_units u LEFT JOIN sm_blocks b ON b.id = u.block_id
 WHERE u.status = 'in_stock' AND sm_can('view')
 GROUP BY u.pack_model_id, u.stage;
$$;
-- set comment to function: "sm_stock"
COMMENT ON FUNCTION "sm_stock" IS 'Supermarket: batteries in stock per model and stage: free, blocked (1 hour) and reserved (confirmed order, or made for a customer work order). A block past its hour counts as free.';

-- create "sm_people" function
CREATE FUNCTION "sm_people" () RETURNS TABLE ("user_id" uuid, "name" text) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.id, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, u.id::text)
  FROM auth.users u
 WHERE (sm_can('lead') OR mf_can('view_production')) AND EXISTS (SELECT 1 FROM sm_blocks b WHERE b.blocked_by = u.id)
 ORDER BY 2;
$$;
-- set comment to function: "sm_people"
COMMENT ON FUNCTION "sm_people" IS 'Supermarket: names of the salespeople who blocked stock, for the sales admin and production.';

-- create "sm_end_expired" function
CREATE FUNCTION "sm_end_expired" () RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  -- one change of the stock at a time: two people cannot block the same battery
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  UPDATE sm_units u SET block_id = NULL
    FROM sm_blocks b
   WHERE b.id = u.block_id AND u.status = 'in_stock' AND b.status = 'blocked' AND b.expires_at <= clock_timestamp();
  UPDATE sm_blocks SET status = 'released', ended_at = expires_at, end_reason = 'The hour ran out'
   WHERE status = 'blocked' AND expires_at <= clock_timestamp();
END;
$$;
-- set comment to function: "sm_end_expired"
COMMENT ON FUNCTION "sm_end_expired" IS 'Supermarket, internal: takes the stock lock for this transaction and ends blocks past their hour. Not callable by users.';

-- create "sm_block" function
CREATE FUNCTION "sm_block" ("p_customer" text, "p_lines" jsonb, "p_note" text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_year text := to_char(timezone('Asia/Kolkata', now()), 'YYYY');
  v_n integer;
  v_id uuid;
  v_line record;
  v_got integer;
  v_model sp_packs%ROWTYPE;
BEGIN
  IF NOT sm_can('block') THEN
    RAISE EXCEPTION 'Only the sales team blocks stock.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_customer IS NULL OR length(btrim(p_customer)) = 0 THEN
    RAISE EXCEPTION 'Type the dealer or customer name.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Add at least one battery.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM sm_end_expired();
  SELECT COALESCE(max(substring(number FROM 9)::integer), 0) + 1 INTO v_n FROM sm_blocks WHERE number LIKE 'BL-' || v_year || '-%';
  INSERT INTO sm_blocks (number, customer_name, note, expires_at)
  VALUES ('BL-' || v_year || '-' || lpad(v_n::text, GREATEST(4, length(v_n::text)), '0'), btrim(p_customer), NULLIF(btrim(p_note), ''), clock_timestamp() + interval '1 hour')
  RETURNING id INTO v_id;
  FOR v_line IN SELECT (l->>'pack_model_id')::uuid AS model, sum((l->>'wanted')::integer)::integer AS wanted, sum((l->>'block')::integer)::integer AS block
                  FROM jsonb_array_elements(p_lines) l GROUP BY 1 LOOP
    SELECT * INTO v_model FROM sp_packs WHERE id = v_line.model;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose each battery from the pack list.' USING ERRCODE = 'check_violation';
    END IF;
    IF v_line.wanted IS NULL OR v_line.block IS NULL OR v_line.wanted < 1 OR v_line.wanted > 500 OR v_line.block < 0 OR v_line.block > v_line.wanted THEN
      RAISE EXCEPTION 'Type how many of each battery (1 to 500).' USING ERRCODE = 'check_violation';
    END IF;
    INSERT INTO sm_block_lines (block_id, pack_model_id, wanted, blocked) VALUES (v_id, v_line.model, v_line.wanted, v_line.block);
    -- finished batteries first (they can leave at once), then the oldest
    UPDATE sm_units SET block_id = v_id
     WHERE id IN (SELECT id FROM sm_units
                   WHERE pack_model_id = v_line.model AND status = 'in_stock' AND block_id IS NULL AND NOT reserved
                   ORDER BY (stage = 'finished') DESC, created_at, number LIMIT v_line.block FOR UPDATE);
    GET DIAGNOSTICS v_got = ROW_COUNT;
    IF v_got < v_line.block THEN
      RAISE EXCEPTION 'Only % free now of % % V % Ah. Check the stock again.', v_got, v_model.chemistry, trim_scale(v_model.voltage_v), trim_scale(v_model.capacity_ah) USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM sm_units WHERE block_id = v_id) THEN
    RAISE EXCEPTION 'There is no free stock to block.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN v_id;
END;
$$;
-- set comment to function: "sm_block"
COMMENT ON FUNCTION "sm_block" IS 'Supermarket, sales: hold free stock for 1 hour for a dealer or customer; lines [{pack_model_id, wanted, block}]. Finished batteries first, then before packing. All or nothing when the stock changed meanwhile.';

-- create "sm_confirm_block" function
CREATE FUNCTION "sm_confirm_block" ("p_block" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_block sm_blocks%ROWTYPE;
BEGIN
  PERFORM sm_end_expired();
  SELECT * INTO v_block FROM sm_blocks WHERE id = p_block;
  IF NOT FOUND OR NOT (sm_can('lead') OR (sm_can('block') AND v_block.blocked_by = auth.uid())) THEN
    RAISE EXCEPTION 'Block not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_block.status <> 'blocked' THEN
    RAISE EXCEPTION 'This block is no longer open. Check the stock and block it again.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE sm_blocks SET status = 'confirmed', confirmed_at = now() WHERE id = p_block;
END;
$$;
-- set comment to function: "sm_confirm_block"
COMMENT ON FUNCTION "sm_confirm_block" IS 'Supermarket: the salesperson (or sales admin) confirms the order within the hour; the stock stays reserved until dispatched or released.';

-- create "sm_release_block" function
CREATE FUNCTION "sm_release_block" ("p_block" uuid, "p_reason" text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_block sm_blocks%ROWTYPE;
BEGIN
  PERFORM sm_end_expired();
  SELECT * INTO v_block FROM sm_blocks WHERE id = p_block;
  IF NOT FOUND OR NOT (sm_can('lead') OR (sm_can('block') AND v_block.blocked_by = auth.uid())) THEN
    RAISE EXCEPTION 'Block not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_block.status NOT IN ('blocked', 'confirmed') THEN
    RAISE EXCEPTION 'This block has already ended.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_block.status = 'confirmed' AND (p_reason IS NULL OR length(btrim(p_reason)) = 0) THEN
    RAISE EXCEPTION 'Say why the confirmed order is cancelled.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE sm_units SET block_id = NULL WHERE block_id = p_block AND status = 'in_stock';
  UPDATE sm_blocks SET status = 'released', ended_at = now(), ended_by = auth.uid(), end_reason = NULLIF(btrim(p_reason), '') WHERE id = p_block;
END;
$$;
-- set comment to function: "sm_release_block"
COMMENT ON FUNCTION "sm_release_block" IS 'Supermarket: the salesperson (or sales admin) gives the stock back; a confirmed order needs a reason. Batteries already dispatched stay dispatched.';

-- create "sm_extend_block" function
CREATE FUNCTION "sm_extend_block" ("p_block" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT sm_can('lead') THEN
    RAISE EXCEPTION 'Only the sales admin gives more time.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM sm_end_expired();
  UPDATE sm_blocks SET expires_at = clock_timestamp() + interval '1 hour' WHERE id = p_block AND status = 'blocked';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This block is no longer open.' USING ERRCODE = 'check_violation';
  END IF;
END;
$$;
-- set comment to function: "sm_extend_block"
COMMENT ON FUNCTION "sm_extend_block" IS 'Supermarket, sales admin: a running block gets a full hour from now.';

-- create "sm_load" function
CREATE FUNCTION "sm_load" ("p_model" uuid, "p_stage" text, "p_quantity" integer, "p_serials" text[] DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_n integer;
  v_serials text[] := ARRAY(SELECT btrim(s) FROM unnest(p_serials) WITH ORDINALITY AS x(s, i) WHERE btrim(s) <> '' ORDER BY i);
  v_twice text;
BEGIN
  IF NOT sm_can('manage') THEN
    RAISE EXCEPTION 'Only the production planner or production admin loads stock.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM sp_packs WHERE id = p_model AND active) THEN
    RAISE EXCEPTION 'Choose the battery from the pack list.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_stage IS NULL OR p_stage NOT IN ('before_packing', 'finished') THEN
    RAISE EXCEPTION 'Choose before packing or finished.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 500 THEN
    RAISE EXCEPTION 'Type how many (1 to 500).' USING ERRCODE = 'check_violation';
  END IF;
  IF cardinality(v_serials) > p_quantity THEN
    RAISE EXCEPTION 'There are more serial numbers than batteries.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  SELECT s INTO v_twice FROM unnest(v_serials) s
   WHERE EXISTS (SELECT 1 FROM sm_units u WHERE u.status <> 'removed' AND (upper(u.serial) = upper(s) OR upper(u.number) = upper(s)))
      OR (SELECT count(*) FROM unnest(v_serials) t WHERE upper(t) = upper(s)) > 1 LIMIT 1;
  IF v_twice IS NOT NULL THEN
    RAISE EXCEPTION 'Serial number % is already there.', v_twice USING ERRCODE = 'unique_violation';
  END IF;
  SELECT COALESCE(max(substring(number FROM 4)::integer), 0) INTO v_n FROM sm_units WHERE number LIKE 'SM-%';
  INSERT INTO sm_units (number, serial, pack_model_id, stage, packed_at)
  SELECT 'SM-' || lpad((v_n + i)::text, GREATEST(5, length((v_n + i)::text)), '0'), v_serials[i], p_model, p_stage, CASE WHEN p_stage = 'finished' THEN now() END
    FROM generate_series(1, p_quantity) i;
  RETURN p_quantity;
END;
$$;
-- set comment to function: "sm_load"
COMMENT ON FUNCTION "sm_load" IS 'Supermarket, production planner or admin: load counted batteries by hand (first load or a correction): model, stage, quantity and optional serial numbers. Each gets its own number SM-NNNNN.';

-- create "sm_mark_packed" function
CREATE FUNCTION "sm_mark_packed" ("p_units" uuid[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT sm_can('pack') THEN
    RAISE EXCEPTION 'Only production marks a battery packed.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  IF EXISTS (SELECT 1 FROM sm_units u JOIN mf_packs p ON p.id = u.mf_pack_id WHERE u.id = ANY (p_units) AND p.status = 'in_line') THEN
    RAISE EXCEPTION 'This battery is on the production line: finish Packing there.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE sm_units SET stage = 'finished', packed_at = now() WHERE id = ANY (p_units) AND status = 'in_stock' AND stage = 'before_packing';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No battery waiting for packing was chosen.' USING ERRCODE = 'check_violation';
  END IF;
END;
$$;
-- set comment to function: "sm_mark_packed"
COMMENT ON FUNCTION "sm_mark_packed" IS 'Supermarket, production: batteries loaded by hand before packing are now packed. Packs on the line move by themselves when Packing is finished.';

-- create "sm_dispatch" function
CREATE FUNCTION "sm_dispatch" ("p_units" uuid[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_n integer;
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
  UPDATE sm_blocks b SET status = 'dispatched', ended_at = now(), ended_by = auth.uid()
   WHERE b.status = 'confirmed' AND b.id IN (SELECT block_id FROM sm_units WHERE id = ANY (p_units))
     AND NOT EXISTS (SELECT 1 FROM sm_units u WHERE u.block_id = b.id AND u.status = 'in_stock');
END;
$$;
-- set comment to function: "sm_dispatch"
COMMENT ON FUNCTION "sm_dispatch" IS 'Supermarket, production planner or admin: packed batteries of a confirmed order (or made for a customer work order) left the store. The order is dispatched when its last battery has left. Until billing does this (phase 3).';

-- create "sm_remove_unit" function
CREATE FUNCTION "sm_remove_unit" ("p_unit" uuid, "p_reason" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_unit sm_units%ROWTYPE;
BEGIN
  IF NOT sm_can('manage') THEN
    RAISE EXCEPTION 'Only the production planner or production admin corrects stock.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Say why.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM sm_end_expired();
  SELECT * INTO v_unit FROM sm_units WHERE id = p_unit AND status = 'in_stock' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This battery is not in stock.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_unit.block_id IS NOT NULL OR v_unit.reserved THEN
    RAISE EXCEPTION 'This battery is held for an order. Release it first.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM mf_packs WHERE id = v_unit.mf_pack_id AND status = 'in_line') THEN
    RAISE EXCEPTION 'This battery is still on the production line.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE sm_units SET status = 'removed', removed_reason = btrim(p_reason), ended_at = now(), ended_by = auth.uid() WHERE id = p_unit;
END;
$$;
-- set comment to function: "sm_remove_unit"
COMMENT ON FUNCTION "sm_remove_unit" IS 'Supermarket, production planner or admin: take a free battery out of the count, with the reason (counted wrong, damaged).';

-- create "sm_free_unit" function
CREATE FUNCTION "sm_free_unit" ("p_unit" uuid, "p_reason" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_unit sm_units%ROWTYPE;
BEGIN
  IF NOT sm_can('manage') THEN
    RAISE EXCEPTION 'Only the production planner or production admin corrects stock.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Say why.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM sm_end_expired();
  SELECT * INTO v_unit FROM sm_units WHERE id = p_unit AND status = 'in_stock' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This battery is not in stock.' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT v_unit.reserved THEN
    RAISE EXCEPTION 'This battery is not reserved for a customer work order.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE sm_units SET reserved = false, freed_by = auth.uid(), freed_reason = btrim(p_reason) WHERE id = p_unit;
END;
$$;
-- set comment to function: "sm_free_unit"
COMMENT ON FUNCTION "sm_free_unit" IS 'Supermarket, production planner or admin: a battery made for a customer work order becomes free stock, with the reason (the customer no longer wants it).';

-- create "sm_follow_pack" function
CREATE FUNCTION "sm_follow_pack" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_finished boolean := NEW.status = 'done';
BEGIN
  IF NOT v_finished AND (NEW.status <> 'in_line' OR NOT EXISTS (SELECT 1 FROM mf_stages WHERE id = NEW.stage_id AND code = 'packing')) THEN
    RETURN NULL;
  END IF;
  INSERT INTO sm_units (number, pack_model_id, stage, mf_pack_id, reserved, packed_at)
  SELECT NEW.number, l.pack_model_id, CASE WHEN v_finished THEN 'finished' ELSE 'before_packing' END, NEW.id, w.kind = 'customer', CASE WHEN v_finished THEN now() END
    FROM mf_work_order_lines l JOIN mf_work_orders w ON w.id = l.work_order_id
   WHERE l.id = NEW.line_id
  ON CONFLICT (mf_pack_id) DO UPDATE SET stage = EXCLUDED.stage, packed_at = EXCLUDED.packed_at;
  RETURN NULL;
END;
$$;
-- set comment to function: "sm_follow_pack"
COMMENT ON FUNCTION "sm_follow_pack" IS 'Supermarket refill: a pack that passed the ageing test enters before packing, and is finished when Packing is finished. Packs of a customer work order come in reserved.';

-- create "sm_follow_work_order" function
CREATE FUNCTION "sm_follow_work_order" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  UPDATE sm_units u SET reserved = false, freed_by = auth.uid(), freed_reason = 'Work order cancelled'
    FROM mf_packs p WHERE p.id = u.mf_pack_id AND p.work_order_id = NEW.id AND u.reserved AND u.status = 'in_stock';
  RETURN NULL;
END;
$$;
-- set comment to function: "sm_follow_work_order"
COMMENT ON FUNCTION "sm_follow_work_order" IS 'Supermarket: when a customer work order is cancelled, its batteries that passed the ageing test stay in stock and become free.';

-- create trigger "sm_follow_pack"
CREATE TRIGGER "sm_follow_pack" AFTER UPDATE OF "stage_id", "status" ON "mf_packs" FOR EACH ROW WHEN ((old.stage_id IS DISTINCT FROM new.stage_id) OR (old.status IS DISTINCT FROM new.status)) EXECUTE FUNCTION "sm_follow_pack"();

-- create trigger "sm_follow_work_order"
CREATE TRIGGER "sm_follow_work_order" AFTER UPDATE OF "status" ON "mf_work_orders" FOR EACH ROW WHEN ((new.status = 'cancelled'::text) AND (old.status IS DISTINCT FROM new.status)) EXECUTE FUNCTION "sm_follow_work_order"();

-- create policy "Supermarket blocks readable"
CREATE POLICY "Supermarket blocks readable" ON "sm_blocks" AS PERMISSIVE FOR SELECT TO PUBLIC USING (((blocked_by = auth.uid()) AND sm_can('block'::text)) OR sm_can('lead'::text) OR mf_can('view_production'::text));

-- create policy "Supermarket block lines readable"
CREATE POLICY "Supermarket block lines readable" ON "sm_block_lines" AS PERMISSIVE FOR SELECT TO PUBLIC USING (EXISTS (SELECT 1 FROM sm_blocks b WHERE (b.id = sm_block_lines.block_id)));

-- create policy "Supermarket units readable"
CREATE POLICY "Supermarket units readable" ON "sm_units" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sm_can('lead'::text) OR mf_can('view_production'::text) OR (EXISTS (SELECT 1 FROM sm_blocks b WHERE (b.id = sm_units.block_id))));

-- Signed-in users only (Atlas does not track GRANT / REVOKE here); each function checks the right inside.
REVOKE ALL ON FUNCTION sm_can(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sm_can(text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION sm_stock() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sm_stock() TO authenticated, service_role;
REVOKE ALL ON FUNCTION sm_people() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sm_people() TO authenticated, service_role;
REVOKE ALL ON FUNCTION sm_block(text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sm_block(text, jsonb, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION sm_confirm_block(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sm_confirm_block(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION sm_release_block(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sm_release_block(uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION sm_extend_block(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sm_extend_block(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION sm_load(uuid, text, integer, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sm_load(uuid, text, integer, text[]) TO authenticated, service_role;
REVOKE ALL ON FUNCTION sm_mark_packed(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sm_mark_packed(uuid[]) TO authenticated, service_role;
REVOKE ALL ON FUNCTION sm_dispatch(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sm_dispatch(uuid[]) TO authenticated, service_role;
REVOKE ALL ON FUNCTION sm_remove_unit(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sm_remove_unit(uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION sm_free_unit(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sm_free_unit(uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION sm_end_expired() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION sm_follow_pack() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION sm_follow_work_order() FROM PUBLIC, anon, authenticated;

-- Packs waiting for packing on the line today are already known: they start in the supermarket. Packs packed earlier are
-- not: nothing records whether they were delivered, so finished stock is counted and loaded by hand.
INSERT INTO sm_units (number, pack_model_id, stage, mf_pack_id, reserved, created_by)
SELECT p.number, l.pack_model_id, 'before_packing', p.id, w.kind = 'customer', NULL
  FROM mf_packs p JOIN mf_stages s ON s.id = p.stage_id JOIN mf_work_order_lines l ON l.id = p.line_id JOIN mf_work_orders w ON w.id = p.work_order_id
 WHERE p.status = 'in_line' AND s.code = 'packing'
ON CONFLICT DO NOTHING;

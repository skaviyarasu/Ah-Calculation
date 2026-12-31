-- Materials and work order requests (supermarket phase 2).
-- The material list, its stock and the recipe of each battery are entered by hand by the production planner or admin.
-- A confirmed supermarket order that is short makes a work order request; the planner checks it against the materials and
-- releases it (materials reserved) or lets it wait. Materials are taken off when assembly of a pack starts. The finished
-- batteries come into the supermarket held for that order.
-- Packs already on the line have no reserved materials: nothing is taken off for them. No existing table changes.
-- Names and meaning follow the canonical model where it has them (DDS-APP-01 0.6: bill_of_material_line, stock_movement);
-- the app keeps its own tables until it moves to genie-core. Different on purpose: stock may go below zero, because a
-- wrong count must not stop the line; the screen then asks for a new count.

-- confirming can say when the customer needs the rest
DROP FUNCTION "sm_confirm_block" (uuid);

-- create "mt_materials" table
CREATE TABLE "mt_materials" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "kind" text NOT NULL,
  "unit" text NOT NULL,
  "low_level" numeric(12,3) NULL,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_by" uuid NULL DEFAULT auth.uid(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "mt_materials_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mt_materials_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mt_materials_name_check" CHECK ((length(btrim(name)) >= 1) AND (length(name) <= 120)),
  CONSTRAINT "mt_materials_kind_check" CHECK (kind = ANY (ARRAY['cell'::text, 'bms'::text, 'strip'::text, 'case'::text, 'wire'::text, 'connector'::text, 'other'::text])),
  CONSTRAINT "mt_materials_unit_check" CHECK (unit = ANY (ARRAY['pcs'::text, 'm'::text, 'kg'::text, 'g'::text, 'litre'::text, 'roll'::text, 'sheet'::text])),
  CONSTRAINT "mt_materials_low_level_check" CHECK (low_level >= (0)::numeric)
);
-- create index "mt_materials_name_key" to table: "mt_materials"
CREATE UNIQUE INDEX "mt_materials_name_key" ON "mt_materials" ((lower(regexp_replace(name, '\s+'::text, ''::text, 'g'::text))));
-- set comment to table: "mt_materials"
COMMENT ON TABLE "mt_materials" IS 'Raw materials and components for production (no canonical entity yet; canonical product is only what is sold): the predefined list people pick from. The same name cannot be there twice, whatever the capitals and spaces. low_level = warn below this free quantity. Written only by mt_save_material.';
-- enable row-level security for "mt_materials" table
ALTER TABLE "mt_materials" ENABLE ROW LEVEL SECURITY;

-- create "mt_bill_of_material_lines" table
CREATE TABLE "mt_bill_of_material_lines" (
  "pack_model_id" uuid NOT NULL,
  "material_id" uuid NOT NULL,
  "quantity" numeric(12,3) NOT NULL,
  PRIMARY KEY ("pack_model_id", "material_id"),
  CONSTRAINT "mt_bill_of_material_lines_pack_model_id_fkey" FOREIGN KEY ("pack_model_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "mt_bill_of_material_lines_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "mt_materials" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mt_bill_of_material_lines_quantity_check" CHECK (quantity > (0)::numeric)
);
-- create index "mt_bill_of_material_lines_material_id_idx" to table: "mt_bill_of_material_lines"
CREATE INDEX "mt_bill_of_material_lines_material_id_idx" ON "mt_bill_of_material_lines" ("material_id");
-- set comment to table: "mt_bill_of_material_lines"
COMMENT ON TABLE "mt_bill_of_material_lines" IS 'Battery recipe, canonical bill_of_material_line: how much of each material goes into one battery of a pack model. Written only by mt_save_recipe.';
-- enable row-level security for "mt_bill_of_material_lines" table
ALTER TABLE "mt_bill_of_material_lines" ENABLE ROW LEVEL SECURITY;

-- create "mt_pack_materials" table
CREATE TABLE "mt_pack_materials" (
  "pack_id" uuid NOT NULL,
  "material_id" uuid NOT NULL,
  "quantity" numeric(12,3) NOT NULL,
  "used_at" timestamptz NULL,
  PRIMARY KEY ("pack_id", "material_id"),
  CONSTRAINT "mt_pack_materials_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "mf_packs" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "mt_pack_materials_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "mt_materials" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mt_pack_materials_quantity_check" CHECK (quantity > (0)::numeric)
);
-- create index "mt_pack_materials_reserved_idx" to table: "mt_pack_materials"
CREATE INDEX "mt_pack_materials_reserved_idx" ON "mt_pack_materials" ("material_id") WHERE (used_at IS NULL);
-- set comment to table: "mt_pack_materials"
COMMENT ON TABLE "mt_pack_materials" IS 'Materials of one pack, copied from the recipe when the pack is released (a later recipe change does not touch it). Reserved until assembly starts (used_at). Packs released before there was a recipe have none.';
-- enable row-level security for "mt_pack_materials" table
ALTER TABLE "mt_pack_materials" ENABLE ROW LEVEL SECURITY;

-- create "mt_stock_movements" table
CREATE TABLE "mt_stock_movements" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "material_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "quantity" numeric(12,3) NOT NULL,
  "note" text NULL,
  "pack_id" uuid NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY ("id"),
  CONSTRAINT "mt_stock_movements_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "mt_materials" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mt_stock_movements_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "mf_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mt_stock_movements_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mt_stock_movements_kind_check" CHECK (kind = ANY (ARRAY['count'::text, 'received'::text, 'returned'::text, 'used'::text])),
  CONSTRAINT "mt_stock_movements_quantity_check" CHECK ((kind = 'count'::text) OR ((kind = 'used'::text) AND (quantity < (0)::numeric)) OR ((kind = ANY (ARRAY['received'::text, 'returned'::text])) AND (quantity > (0)::numeric))),
  CONSTRAINT "mt_stock_movements_note_check" CHECK (length(note) <= 500)
);
-- create index "mt_stock_movements_material_id_created_at_idx" to table: "mt_stock_movements"
CREATE INDEX "mt_stock_movements_material_id_created_at_idx" ON "mt_stock_movements" ("material_id", "created_at");
-- create index "mt_stock_movements_pack_id_idx" to table: "mt_stock_movements"
CREATE INDEX "mt_stock_movements_pack_id_idx" ON "mt_stock_movements" ("pack_id");
-- set comment to table: "mt_stock_movements"
COMMENT ON TABLE "mt_stock_movements" IS 'Canonical stock_movement for materials: every change of the stock; the stock on the shelf is their sum. count = difference to a count by hand, received, returned (reusable parts), used (assembly of a pack started). Never changed afterwards. Written only by the mt_ functions.';
-- enable row-level security for "mt_stock_movements" table
ALTER TABLE "mt_stock_movements" ENABLE ROW LEVEL SECURITY;

-- create "mf_requests" table
CREATE TABLE "mf_requests" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "number" text NOT NULL,
  "kind" text NOT NULL,
  "customer_name" text NULL,
  "customer_phone" text NULL,
  "needed_on" date NULL,
  "note" text NULL,
  "status" text NOT NULL DEFAULT 'open',
  "block_id" uuid NULL,
  "work_order_id" uuid NULL,
  "short_reason" text NULL,
  "cancel_reason" text NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "ended_at" timestamptz NULL,
  "ended_by" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "mf_requests_number_key" UNIQUE ("number"),
  CONSTRAINT "mf_requests_block_id_key" UNIQUE ("block_id"),
  CONSTRAINT "mf_requests_work_order_id_key" UNIQUE ("work_order_id"),
  CONSTRAINT "mf_requests_block_id_fkey" FOREIGN KEY ("block_id") REFERENCES "sm_blocks" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_requests_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "mf_work_orders" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_requests_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mf_requests_ended_by_fkey" FOREIGN KEY ("ended_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mf_requests_kind_check" CHECK (kind = ANY (ARRAY['customer'::text, 'stock'::text])),
  CONSTRAINT "mf_requests_customer_check" CHECK ((length(customer_name) <= 120) AND ((kind <> 'customer'::text) OR (length(btrim(customer_name)) >= 1))),
  CONSTRAINT "mf_requests_customer_phone_check" CHECK (customer_phone ~ '^\+?[0-9]{7,15}$'::text),
  CONSTRAINT "mf_requests_status_check" CHECK (status = ANY (ARRAY['open'::text, 'released'::text, 'cancelled'::text])),
  CONSTRAINT "mf_requests_released_check" CHECK ((status <> 'released'::text) OR (work_order_id IS NOT NULL)),
  CONSTRAINT "mf_requests_cancelled_check" CHECK ((status = 'cancelled'::text) = (cancel_reason IS NOT NULL)),
  CONSTRAINT "mf_requests_text_check" CHECK ((length(note) <= 1000) AND (length(short_reason) <= 500) AND (length(cancel_reason) <= 500))
);
-- set comment to table: "mf_requests"
COMMENT ON TABLE "mf_requests" IS 'Work order request WR-YYYY-NNNN: batteries still to be released to production, checked against the materials. From a confirmed supermarket order that is short (block_id) or from the planner. open (waiting for material when short), released (work_order_id; short_reason when released although material was short) or cancelled with a reason. Written only by functions.';
-- enable row-level security for "mf_requests" table
ALTER TABLE "mf_requests" ENABLE ROW LEVEL SECURITY;

-- create "mf_request_lines" table
CREATE TABLE "mf_request_lines" (
  "request_id" uuid NOT NULL,
  "pack_model_id" uuid NOT NULL,
  "quantity" integer NOT NULL,
  PRIMARY KEY ("request_id", "pack_model_id"),
  CONSTRAINT "mf_request_lines_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "mf_requests" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "mf_request_lines_pack_model_id_fkey" FOREIGN KEY ("pack_model_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_request_lines_quantity_check" CHECK ((quantity >= 1) AND (quantity <= 500))
);
-- set comment to table: "mf_request_lines"
COMMENT ON TABLE "mf_request_lines" IS 'Batteries of a work order request.';
-- enable row-level security for "mf_request_lines" table
ALTER TABLE "mf_request_lines" ENABLE ROW LEVEL SECURITY;

-- create "mt_stock" function
CREATE FUNCTION "mt_stock" () RETURNS TABLE ("material_id" uuid, "on_hand" numeric, "reserved" numeric, "counted" boolean) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT m.id, COALESCE(v.n, 0), COALESCE(r.n, 0), v.n IS NOT NULL
  FROM mt_materials m
  LEFT JOIN (SELECT x.material_id, sum(x.quantity) AS n FROM mt_stock_movements x GROUP BY 1) v ON v.material_id = m.id
  LEFT JOIN (SELECT x.material_id, sum(x.quantity) AS n FROM mt_pack_materials x JOIN mf_packs p ON p.id = x.pack_id
              WHERE x.used_at IS NULL AND p.status = 'in_line' GROUP BY 1) r ON r.material_id = m.id
 WHERE mf_can('view_production');
$$;
-- set comment to function: "mt_stock"
COMMENT ON FUNCTION "mt_stock" IS 'Materials, production: on the shelf (may be below zero when more was used than counted) and reserved for released packs whose assembly has not started. Free = on_hand - reserved. counted = there is a count or receipt.';

-- create "mt_history" function
CREATE FUNCTION "mt_history" ("p_material" uuid) RETURNS TABLE ("id" uuid, "kind" text, "quantity" numeric, "note" text, "pack_number" text, "person" text, "created_at" timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT m.id, m.kind, m.quantity, m.note, p.number, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email), m.created_at
  FROM mt_stock_movements m LEFT JOIN mf_packs p ON p.id = m.pack_id LEFT JOIN auth.users u ON u.id = m.created_by
 WHERE m.material_id = p_material AND mf_can('view_production')
 ORDER BY m.created_at DESC LIMIT 50;
$$;
-- set comment to function: "mt_history"
COMMENT ON FUNCTION "mt_history" IS 'Materials, production: the last 50 changes of one material, who and why.';

-- create "mt_count" function
CREATE FUNCTION "mt_count" ("p_material" uuid, "p_counted" numeric, "p_note" text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin counts materials.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_counted IS NULL OR p_counted < 0 OR p_counted > 10000000 THEN
    RAISE EXCEPTION 'Type how much you counted (0 or more).' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('mt_stock'));
  IF NOT EXISTS (SELECT 1 FROM mt_materials WHERE id = p_material AND is_active) THEN
    RAISE EXCEPTION 'Material not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF COALESCE(length(btrim(p_note)), 0) = 0 AND EXISTS (SELECT 1 FROM mt_stock_movements WHERE material_id = p_material) THEN
    RAISE EXCEPTION 'Say why the stock is corrected.' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO mt_stock_movements (material_id, kind, quantity, note)
  SELECT p_material, 'count', round(p_counted, 3) - COALESCE(sum(quantity), 0), COALESCE(NULLIF(btrim(p_note), ''), 'First count') FROM mt_stock_movements WHERE material_id = p_material;
END;
$$;
-- set comment to function: "mt_count"
COMMENT ON FUNCTION "mt_count" IS 'Materials, production planner or admin: what is on the shelf now, counted by hand; the difference is written. After the first count a reason is needed.';

-- create "mt_add" function
CREATE FUNCTION "mt_add" ("p_material" uuid, "p_quantity" numeric, "p_kind" text, "p_note" text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin adds materials.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('received', 'returned') THEN
    RAISE EXCEPTION 'Choose goods received or parts added back.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_quantity IS NULL OR round(p_quantity, 3) <= 0 OR p_quantity > 10000000 THEN
    RAISE EXCEPTION 'Type how much came in (more than 0).' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM mt_materials WHERE id = p_material AND is_active) THEN
    RAISE EXCEPTION 'Material not found.' USING ERRCODE = 'no_data_found';
  END IF;
  INSERT INTO mt_stock_movements (material_id, kind, quantity, note) VALUES (p_material, p_kind, round(p_quantity, 3), NULLIF(btrim(p_note), ''));
END;
$$;
-- set comment to function: "mt_add"
COMMENT ON FUNCTION "mt_add" IS 'Materials, production planner or admin: goods received, or reusable parts added back.';

-- create "mt_save_material" function
CREATE FUNCTION "mt_save_material" ("p_id" uuid, "p_name" text, "p_kind" text, "p_unit" text, "p_low" numeric DEFAULT NULL, "p_active" boolean DEFAULT true, "p_first_count" numeric DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_id uuid;
  v_name text := regexp_replace(btrim(p_name), '\s+', ' ', 'g');
  v_old mt_materials%ROWTYPE;
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin changes the material list.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_name IS NULL OR v_name = '' THEN
    RAISE EXCEPTION 'Type the name of the material.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('mt_stock'));
  IF EXISTS (SELECT 1 FROM mt_materials WHERE lower(regexp_replace(name, '\s+', '', 'g')) = lower(regexp_replace(v_name, '\s+', '', 'g')) AND id IS DISTINCT FROM p_id) THEN
    RAISE EXCEPTION '% is already in the material list.', v_name USING ERRCODE = 'unique_violation';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO mt_materials (name, kind, unit, low_level) VALUES (v_name, p_kind, p_unit, p_low) RETURNING id INTO v_id;
    IF p_first_count IS NOT NULL THEN
      PERFORM mt_count(v_id, p_first_count, NULL);
    END IF;
    RETURN v_id;
  END IF;
  SELECT * INTO v_old FROM mt_materials WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Material not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_old.unit <> p_unit AND (EXISTS (SELECT 1 FROM mt_stock_movements WHERE material_id = p_id) OR EXISTS (SELECT 1 FROM mt_bill_of_material_lines WHERE material_id = p_id) OR EXISTS (SELECT 1 FROM mt_pack_materials WHERE material_id = p_id)) THEN
    RAISE EXCEPTION 'The unit cannot change once the material is counted or in a recipe. Add a new material instead.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT p_active AND EXISTS (SELECT 1 FROM mt_bill_of_material_lines WHERE material_id = p_id) THEN
    RAISE EXCEPTION 'This material is still in a battery recipe. Take it out there first.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE mt_materials SET name = v_name, kind = p_kind, unit = p_unit, low_level = p_low, is_active = p_active, updated_by = auth.uid(), updated_at = now() WHERE id = p_id;
  RETURN p_id;
END;
$$;
-- set comment to function: "mt_save_material"
COMMENT ON FUNCTION "mt_save_material" IS 'Materials, production planner or admin: add (p_id null, with an optional first count) or change a material of the list, or take it out of use.';

-- create "mt_save_recipe" function
CREATE FUNCTION "mt_save_recipe" ("p_model" uuid, "p_lines" jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin changes a battery recipe.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM sp_packs WHERE id = p_model) THEN
    RAISE EXCEPTION 'Choose the battery from the pack list.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' THEN
    RAISE EXCEPTION 'The recipe could not be read.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('mt_stock'));
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_lines) l WHERE NOT EXISTS (SELECT 1 FROM mt_materials m WHERE m.id = (l->>'material_id')::uuid AND m.is_active)) THEN
    RAISE EXCEPTION 'Choose each material from the list.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_lines) l WHERE COALESCE(round((l->>'quantity')::numeric, 3), 0) NOT BETWEEN 0.001 AND 100000) THEN
    RAISE EXCEPTION 'Type how much of each material goes into one battery.' USING ERRCODE = 'check_violation';
  END IF;
  IF (SELECT count(*) <> count(DISTINCT l->>'material_id') FROM jsonb_array_elements(p_lines) l) THEN
    RAISE EXCEPTION 'A material is in the recipe twice.' USING ERRCODE = 'check_violation';
  END IF;
  DELETE FROM mt_bill_of_material_lines WHERE pack_model_id = p_model;
  INSERT INTO mt_bill_of_material_lines (pack_model_id, material_id, quantity)
  SELECT p_model, (l->>'material_id')::uuid, round((l->>'quantity')::numeric, 3) FROM jsonb_array_elements(p_lines) l;
END;
$$;
-- set comment to function: "mt_save_recipe"
COMMENT ON FUNCTION "mt_save_recipe" IS 'Materials, production planner or admin: the whole recipe of a battery, lines [{material_id, quantity}] for one battery. Packs already released keep the recipe they were released with.';

-- create "mt_short_text" function
CREATE FUNCTION "mt_short_text" ("p_lines" jsonb) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT string_agg(m.name || ' ' || trim_scale(n.need - GREATEST(s.free, 0)) || ' ' || m.unit, ', ' ORDER BY m.name)
  FROM (SELECT r.material_id, sum(r.quantity * (l->>'quantity')::integer) AS need
          FROM jsonb_array_elements(p_lines) l JOIN mt_bill_of_material_lines r ON r.pack_model_id = (l->>'pack_model_id')::uuid GROUP BY 1) n
  JOIN mt_materials m ON m.id = n.material_id
  CROSS JOIN LATERAL (SELECT COALESCE((SELECT sum(x.quantity) FROM mt_stock_movements x WHERE x.material_id = m.id), 0)
          - COALESCE((SELECT sum(x.quantity) FROM mt_pack_materials x JOIN mf_packs p ON p.id = x.pack_id WHERE x.material_id = m.id AND x.used_at IS NULL AND p.status = 'in_line'), 0) AS free) s
 WHERE n.need > s.free;
$$;
-- set comment to function: "mt_short_text"
COMMENT ON FUNCTION "mt_short_text" IS 'Materials, internal: what is short for lines [{pack_model_id, quantity}], as text, or null when everything is there. Batteries without a recipe are not checked. Not callable by users.';

-- create "mt_plan_pack" function
CREATE FUNCTION "mt_plan_pack" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  INSERT INTO mt_pack_materials (pack_id, material_id, quantity)
  SELECT NEW.id, r.material_id, r.quantity FROM mf_work_order_lines l JOIN mt_bill_of_material_lines r ON r.pack_model_id = l.pack_model_id WHERE l.id = NEW.line_id;
  RETURN NULL;
END;
$$;
-- set comment to function: "mt_plan_pack"
COMMENT ON FUNCTION "mt_plan_pack" IS 'Materials: a pack released to the line (also the replacement of a failed one) reserves the materials of its recipe.';

-- create "mt_use_pack" function
CREATE FUNCTION "mt_use_pack" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM mf_packs WHERE id = NEW.pack_id AND status = 'in_line') THEN
    RETURN NULL;
  END IF;
  WITH used AS (UPDATE mt_pack_materials SET used_at = now() WHERE pack_id = NEW.pack_id AND used_at IS NULL RETURNING material_id, quantity)
  INSERT INTO mt_stock_movements (material_id, kind, quantity, pack_id) SELECT material_id, 'used', -quantity, NEW.pack_id FROM used;
  RETURN NULL;
END;
$$;
-- set comment to function: "mt_use_pack"
COMMENT ON FUNCTION "mt_use_pack" IS 'Materials: when the first stage of a pack (assembly) starts, its reserved materials are taken off the stock, once. Never stops production: the stock may go below zero until it is counted again.';

-- create "mf_add_request" function
CREATE FUNCTION "mf_add_request" ("p_kind" text, "p_customer" text, "p_phone" text, "p_needed" date, "p_note" text, "p_lines" jsonb, "p_block" uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_year text := to_char(timezone('Asia/Kolkata', now()), 'YYYY');
  v_n integer;
  v_id uuid;
  v_gone text;
BEGIN
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Add at least one battery.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_needed < (timezone('Asia/Kolkata', now()))::date THEN
    RAISE EXCEPTION 'The date cannot be in the past.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_lines) l WHERE NOT EXISTS (SELECT 1 FROM sp_packs s WHERE s.id = (l->>'pack_model_id')::uuid)) THEN
    RAISE EXCEPTION 'Choose each battery from the pack list.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT s.chemistry || ' ' || trim_scale(s.voltage_v) || ' V ' || trim_scale(s.capacity_ah) || ' Ah' INTO v_gone
    FROM jsonb_array_elements(p_lines) l JOIN sp_packs s ON s.id = (l->>'pack_model_id')::uuid WHERE NOT s.active LIMIT 1;
  IF v_gone IS NOT NULL THEN
    RAISE EXCEPTION '% is no longer made. Order only what is in stock.', v_gone USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_lines) l WHERE COALESCE((l->>'quantity')::integer, 0) NOT BETWEEN 1 AND 500)
     OR (SELECT sum((l->>'quantity')::integer) FROM jsonb_array_elements(p_lines) l) > 500 THEN
    RAISE EXCEPTION 'A work order holds 1 to 500 batteries.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('mf_request_number'));
  SELECT COALESCE(max(substring(number FROM 9)::integer), 0) + 1 INTO v_n FROM mf_requests WHERE number LIKE 'WR-' || v_year || '-%';
  INSERT INTO mf_requests (number, kind, customer_name, customer_phone, needed_on, note, block_id)
  VALUES ('WR-' || v_year || '-' || lpad(v_n::text, GREATEST(4, length(v_n::text)), '0'), p_kind, NULLIF(btrim(p_customer), ''),
          NULLIF(regexp_replace(COALESCE(p_phone, ''), '[\s-]', '', 'g'), ''), p_needed, NULLIF(btrim(p_note), ''), p_block)
  RETURNING id INTO v_id;
  INSERT INTO mf_request_lines (request_id, pack_model_id, quantity)
  SELECT v_id, (l->>'pack_model_id')::uuid, sum((l->>'quantity')::integer) FROM jsonb_array_elements(p_lines) l GROUP BY 2;
  RETURN v_id;
END;
$$;
-- set comment to function: "mf_add_request"
COMMENT ON FUNCTION "mf_add_request" IS 'Work order requests, internal: writes one request with its batteries [{pack_model_id, quantity}]. The caller checks the right. Not callable by users.';

-- create "mf_release_request" function
CREATE FUNCTION "mf_release_request" ("p_request" uuid, "p_promised" date, "p_reason" text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_request mf_requests%ROWTYPE;
  v_lines jsonb;
  v_short text;
  v_order uuid;
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin releases work orders.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- always in this order: the battery stock (sales may cancel the order now), then the materials (two releases cannot take the same)
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  PERFORM pg_advisory_xact_lock(hashtext('mt_stock'));
  SELECT * INTO v_request FROM mf_requests WHERE id = p_request FOR UPDATE;
  IF NOT FOUND OR v_request.status <> 'open' THEN
    RAISE EXCEPTION 'This request is no longer open.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT jsonb_agg(jsonb_build_object('pack_model_id', pack_model_id, 'quantity', quantity)) INTO v_lines FROM mf_request_lines WHERE request_id = p_request;
  v_short := mt_short_text(v_lines);
  IF v_short IS NOT NULL AND COALESCE(length(btrim(p_reason)), 0) = 0 THEN
    RAISE EXCEPTION 'Material is short: %. Wait for it, or say why you release now.', v_short USING ERRCODE = 'check_violation';
  END IF;
  v_order := mf_create_work_order(v_request.kind, v_request.customer_name, v_request.customer_phone, p_promised, v_request.note, v_lines);
  UPDATE mf_requests SET status = 'released', work_order_id = v_order, ended_at = now(), ended_by = auth.uid(),
         short_reason = CASE WHEN v_short IS NOT NULL THEN btrim(p_reason) END
   WHERE id = p_request;
  RETURN v_order;
END;
$$;
-- set comment to function: "mf_release_request"
COMMENT ON FUNCTION "mf_release_request" IS 'Production planner or admin: release a request as a work order (one pack per battery, materials reserved). When material is short a reason is needed and kept.';

-- create "mf_new_work_order" function
CREATE FUNCTION "mf_new_work_order" ("p_kind" text, "p_customer" text, "p_phone" text, "p_promised" date, "p_note" text, "p_lines" jsonb, "p_release" boolean DEFAULT true, "p_reason" text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_request uuid;
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin creates work orders.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- the locks of mf_release_request, before the request number
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  PERFORM pg_advisory_xact_lock(hashtext('mt_stock'));
  v_request := mf_add_request(p_kind, p_customer, p_phone, p_promised, p_note, p_lines, NULL);
  IF NOT p_release THEN
    RETURN NULL;
  END IF;
  RETURN mf_release_request(v_request, p_promised, p_reason);
END;
$$;
-- set comment to function: "mf_new_work_order"
COMMENT ON FUNCTION "mf_new_work_order" IS 'Production planner or admin: a work order of their own, checked against the materials and released at once (returns the work order), or kept as a request waiting for material (returns null).';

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

-- create "sm_close_order" function
CREATE FUNCTION "sm_close_order" ("p_block" uuid, "p_reason" text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_left boolean;
BEGIN
  IF EXISTS (SELECT 1 FROM sm_units WHERE block_id = p_block AND status = 'in_stock')
     OR EXISTS (SELECT 1 FROM mf_requests r LEFT JOIN mf_work_orders w ON w.id = r.work_order_id
                 WHERE r.block_id = p_block AND (r.status = 'open' OR (r.status = 'released' AND w.status = 'open'
                   AND EXISTS (SELECT 1 FROM mf_packs p WHERE p.work_order_id = w.id AND p.status = 'in_line')))) THEN
    RETURN;
  END IF;
  v_left := EXISTS (SELECT 1 FROM sm_units WHERE block_id = p_block AND status = 'dispatched');
  UPDATE sm_blocks SET status = CASE WHEN v_left THEN 'dispatched' ELSE 'released' END, ended_at = now(), ended_by = auth.uid(), end_reason = left(p_reason, 500)
   WHERE id = p_block AND status = 'confirmed';
END;
$$;
-- set comment to function: "sm_close_order"
COMMENT ON FUNCTION "sm_close_order" IS 'Supermarket, internal: ends a confirmed order once nothing of it is in stock or still to be made: dispatched, or released when nothing ever left. Not callable by users.';

-- create "sm_ask_work_order" function
CREATE FUNCTION "sm_ask_work_order" ("p_customer" text, "p_lines" jsonb, "p_needed" date DEFAULT NULL, "p_note" text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_year text := to_char(timezone('Asia/Kolkata', now()), 'YYYY');
  v_n integer;
  v_id uuid;
BEGIN
  IF NOT sm_can('block') THEN
    RAISE EXCEPTION 'Only the sales team sends orders.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_customer IS NULL OR length(btrim(p_customer)) = 0 THEN
    RAISE EXCEPTION 'Type the dealer or customer name.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM sm_end_expired();
  IF p_lines IS NOT NULL AND jsonb_typeof(p_lines) = 'array' AND EXISTS (SELECT 1 FROM sm_units u JOIN jsonb_array_elements(p_lines) l ON (l->>'pack_model_id')::uuid = u.pack_model_id
              WHERE u.status = 'in_stock' AND u.block_id IS NULL AND NOT u.reserved) THEN
    RAISE EXCEPTION 'There is free stock now. Check the stock again and block it first.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT COALESCE(max(substring(number FROM 9)::integer), 0) + 1 INTO v_n FROM sm_blocks WHERE number LIKE 'BL-' || v_year || '-%';
  INSERT INTO sm_blocks (number, customer_name, note, status, expires_at, confirmed_at)
  VALUES ('BL-' || v_year || '-' || lpad(v_n::text, GREATEST(4, length(v_n::text)), '0'), btrim(p_customer), NULLIF(btrim(p_note), ''), 'confirmed', now(), now())
  RETURNING id INTO v_id;
  PERFORM mf_add_request('customer', p_customer, NULL, p_needed, p_note, p_lines, v_id);
  INSERT INTO sm_block_lines (block_id, pack_model_id, wanted, blocked)
  SELECT v_id, l.pack_model_id, l.quantity, 0 FROM mf_request_lines l JOIN mf_requests r ON r.id = l.request_id WHERE r.block_id = v_id;
  RETURN v_id;
END;
$$;
-- set comment to function: "sm_ask_work_order"
COMMENT ON FUNCTION "sm_ask_work_order" IS 'Supermarket, sales: an order with nothing free in stock: confirmed at once, with a work order request for all of it. Lines [{pack_model_id, quantity}].';

-- create "sm_confirm_block" function
CREATE FUNCTION "sm_confirm_block" ("p_block" uuid, "p_needed" date DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_block sm_blocks%ROWTYPE;
  v_short jsonb;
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
  SELECT jsonb_agg(jsonb_build_object('pack_model_id', pack_model_id, 'quantity', wanted - blocked)) INTO v_short
    FROM sm_block_lines WHERE block_id = p_block AND wanted > blocked;
  IF v_short IS NOT NULL THEN
    PERFORM mf_add_request('customer', v_block.customer_name, NULL, p_needed, v_block.note, v_short, p_block);
  END IF;
END;
$$;
-- set comment to function: "sm_confirm_block"
COMMENT ON FUNCTION "sm_confirm_block" IS 'Supermarket: the salesperson (or sales admin) confirms the order within the hour; the stock stays reserved until dispatched or released. What is short goes to the planner as a work order request (p_needed = when the customer needs it).';

-- modify "sm_release_block" function
CREATE OR REPLACE FUNCTION "sm_release_block" ("p_block" uuid, "p_reason" text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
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
  UPDATE mf_requests SET status = 'cancelled', cancel_reason = left('Order cancelled by sales: ' || btrim(p_reason), 500), ended_at = now(), ended_by = auth.uid()
   WHERE block_id = p_block AND status = 'open';
END;
$$;
-- set comment to function: "sm_release_block"
COMMENT ON FUNCTION "sm_release_block" IS 'Supermarket: the salesperson (or sales admin) gives the stock back; a confirmed order needs a reason. Batteries already dispatched stay dispatched. An open work order request ends too; a work order already released goes on and its batteries come in free.';

-- modify "sm_dispatch" function
CREATE OR REPLACE FUNCTION "sm_dispatch" ("p_units" uuid[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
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
  PERFORM sm_close_order(b.block_id) FROM (SELECT DISTINCT block_id FROM sm_units WHERE id = ANY (p_units) AND block_id IS NOT NULL) b;
END;
$$;
-- set comment to function: "sm_dispatch"
COMMENT ON FUNCTION "sm_dispatch" IS 'Supermarket, production planner or admin: packed batteries of a confirmed order (or made for a customer work order) left the store. The order is dispatched when its last battery has left and none is still to be made. Until billing does this (phase 3).';

-- modify "sm_follow_pack" function
CREATE OR REPLACE FUNCTION "sm_follow_pack" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_finished boolean := NEW.status = 'done';
BEGIN
  IF NOT v_finished AND (NEW.status <> 'in_line' OR NOT EXISTS (SELECT 1 FROM mf_stages WHERE id = NEW.stage_id AND code = 'packing')) THEN
    RETURN NULL;
  END IF;
  -- sales may cancel the order at the same moment
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  INSERT INTO sm_units (number, pack_model_id, stage, mf_pack_id, reserved, block_id, packed_at)
  SELECT NEW.number, l.pack_model_id, CASE WHEN v_finished THEN 'finished' ELSE 'before_packing' END, NEW.id,
         w.kind = 'customer' AND r.block_id IS NULL, b.id, CASE WHEN v_finished THEN now() END
    FROM mf_work_order_lines l JOIN mf_work_orders w ON w.id = l.work_order_id
    LEFT JOIN mf_requests r ON r.work_order_id = w.id
    LEFT JOIN sm_blocks b ON b.id = r.block_id AND b.status = 'confirmed'
   WHERE l.id = NEW.line_id
  ON CONFLICT (mf_pack_id) DO UPDATE SET stage = EXCLUDED.stage, packed_at = EXCLUDED.packed_at;
  RETURN NULL;
END;
$$;
-- set comment to function: "sm_follow_pack"
COMMENT ON FUNCTION "sm_follow_pack" IS 'Supermarket refill: a pack that passed the ageing test enters before packing, and is finished when Packing is finished. Made for a supermarket order: held for that order (free when sales cancelled it). Other customer work orders: reserved.';

-- modify "sm_follow_work_order" function
CREATE OR REPLACE FUNCTION "sm_follow_work_order" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_block uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  UPDATE sm_units u SET reserved = false, freed_by = auth.uid(), freed_reason = 'Work order cancelled'
    FROM mf_packs p WHERE p.id = u.mf_pack_id AND p.work_order_id = NEW.id AND u.reserved AND u.status = 'in_stock';
  UPDATE mf_requests SET status = 'cancelled', cancel_reason = left('Work order cancelled: ' || NEW.cancel_reason, 500), ended_at = now(), ended_by = auth.uid()
   WHERE work_order_id = NEW.id AND status = 'released' RETURNING block_id INTO v_block;
  IF v_block IS NOT NULL THEN
    PERFORM sm_close_order(v_block, 'Work order cancelled: ' || NEW.cancel_reason);
  END IF;
  RETURN NULL;
END;
$$;
-- set comment to function: "sm_follow_work_order"
COMMENT ON FUNCTION "sm_follow_work_order" IS 'Supermarket: when a work order is cancelled its request ends with the reason. Good batteries stay in stock: free, or still held when made for a supermarket order.';

-- create "mf_cancel_request" function
CREATE FUNCTION "mf_cancel_request" ("p_request" uuid, "p_reason" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_block uuid;
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin turns down a request.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Say why.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  UPDATE mf_requests SET status = 'cancelled', cancel_reason = btrim(p_reason), ended_at = now(), ended_by = auth.uid()
   WHERE id = p_request AND status = 'open' RETURNING block_id INTO v_block;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This request is no longer open.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_block IS NOT NULL THEN
    PERFORM sm_close_order(v_block, 'Not made: ' || btrim(p_reason));
  END IF;
END;
$$;
-- set comment to function: "mf_cancel_request"
COMMENT ON FUNCTION "mf_cancel_request" IS 'Production planner or admin: turn down an open request with the reason, which sales sees on the order. Batteries already held for the order stay held.';

-- create trigger "mt_plan_pack"
CREATE TRIGGER "mt_plan_pack" AFTER INSERT ON "mf_packs" FOR EACH ROW EXECUTE FUNCTION "mt_plan_pack"();

-- create trigger "mt_use_pack"
CREATE TRIGGER "mt_use_pack" AFTER INSERT ON "mf_stage_logs" FOR EACH ROW EXECUTE FUNCTION "mt_use_pack"();

-- create policy "Materials readable"
CREATE POLICY "Materials readable" ON "mt_materials" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('view_production'::text));

-- create policy "Battery recipes readable"
CREATE POLICY "Battery recipes readable" ON "mt_bill_of_material_lines" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('view_production'::text));

-- create policy "Pack materials readable"
CREATE POLICY "Pack materials readable" ON "mt_pack_materials" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('view_production'::text));

-- create policy "Material moves readable"
CREATE POLICY "Material moves readable" ON "mt_stock_movements" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('view_production'::text));

-- create policy "Work order requests readable"
CREATE POLICY "Work order requests readable" ON "mf_requests" AS PERMISSIVE FOR SELECT TO PUBLIC USING (mf_can('view_production'::text) OR sm_can('lead'::text) OR (EXISTS (SELECT 1 FROM sm_blocks b WHERE (b.id = mf_requests.block_id))));

-- create policy "Work order request lines readable"
CREATE POLICY "Work order request lines readable" ON "mf_request_lines" AS PERMISSIVE FOR SELECT TO PUBLIC USING (EXISTS (SELECT 1 FROM mf_requests r WHERE (r.id = mf_request_lines.request_id)));

-- Signed-in users only (Atlas does not track GRANT / REVOKE here); each function checks the right inside.
REVOKE ALL ON FUNCTION mt_stock() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mt_stock() TO authenticated, service_role;
REVOKE ALL ON FUNCTION mt_history(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mt_history(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mt_count(uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mt_count(uuid, numeric, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mt_add(uuid, numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mt_add(uuid, numeric, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mt_save_material(uuid, text, text, text, numeric, boolean, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mt_save_material(uuid, text, text, text, numeric, boolean, numeric) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mt_save_recipe(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mt_save_recipe(uuid, jsonb) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mf_release_request(uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mf_release_request(uuid, date, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mf_new_work_order(text, text, text, date, text, jsonb, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mf_new_work_order(text, text, text, date, text, jsonb, boolean, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mf_request_progress() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mf_request_progress() TO authenticated, service_role;
REVOKE ALL ON FUNCTION sm_ask_work_order(text, jsonb, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sm_ask_work_order(text, jsonb, date, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION sm_confirm_block(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sm_confirm_block(uuid, date) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mf_cancel_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mf_cancel_request(uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mt_short_text(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION mt_plan_pack() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION mt_use_pack() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION mf_add_request(text, text, text, date, text, jsonb, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION sm_close_order(uuid, text) FROM PUBLIC, anon, authenticated;

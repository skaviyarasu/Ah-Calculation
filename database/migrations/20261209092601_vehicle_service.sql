-- KAN-82: vehicle service objects carry a vs_ prefix, because hosted already has an unrelated job_cards system.
-- Create sequence "vs_job_card_no_seq"
CREATE SEQUENCE "vs_job_card_no_seq";
-- Create "vehicle_service_can" function
CREATE FUNCTION "vehicle_service_can" ("p_permission" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT is_current_user_admin() OR current_user_has_any_permission(p_permission, 'vehicle_service'); $$;
-- Create "vs_job_cards" table
CREATE TABLE "vs_job_cards" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_no" text NULL,
  "branch_id" uuid NULL,
  "customer_contact_id" uuid NULL,
  "customer_name" text NOT NULL,
  "customer_phone" text NULL,
  "vehicle_reg_no" text NOT NULL,
  "vehicle_make_model" text NULL,
  "odometer_km" numeric NULL,
  "received_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "expected_delivery_at" timestamptz NULL,
  "status" text NOT NULL DEFAULT 'open',
  "notes" text NULL,
  "completed_at" timestamptz NULL,
  "completed_by" uuid NULL,
  "closed_at" timestamptz NULL,
  "closed_by" uuid NULL,
  "created_by" uuid NOT NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "revised_delivery_at" timestamptz NULL,
  "delivered_at" timestamptz NULL,
  "delivered_by" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_cards_job_card_no_key" UNIQUE ("job_card_no"),
  CONSTRAINT "vs_job_cards_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_cards_closed_by_fkey" FOREIGN KEY ("closed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_cards_completed_by_fkey" FOREIGN KEY ("completed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_cards_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_cards_customer_contact_id_fkey" FOREIGN KEY ("customer_contact_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_cards_delivered_by_fkey" FOREIGN KEY ("delivered_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_cards_status_check" CHECK (status = ANY (ARRAY['open'::text, 'completed'::text, 'closed'::text]))
);
-- Create index "vs_job_cards_delivery_idx" to table: "vs_job_cards"
CREATE INDEX "vs_job_cards_delivery_idx" ON "vs_job_cards" ("delivered_at", "expected_delivery_at");
-- Create index "vs_job_cards_reg_idx" to table: "vs_job_cards"
CREATE INDEX "vs_job_cards_reg_idx" ON "vs_job_cards" ((upper(vehicle_reg_no)));
-- Create index "vs_job_cards_status_idx" to table: "vs_job_cards"
CREATE INDEX "vs_job_cards_status_idx" ON "vs_job_cards" ("status", "received_at" DESC);
-- Set comment to table: "vs_job_cards"
COMMENT ON TABLE "vs_job_cards" IS 'Vehicle service job cards: open (advisor) -> completed (accounts add charges) -> closed (read-only). Never deleted.';
-- Enable row-level security for "vs_job_cards" table
ALTER TABLE "vs_job_cards" ENABLE ROW LEVEL SECURITY;
-- Create "vs_job_card_delivery_revisions" table
CREATE TABLE "vs_job_card_delivery_revisions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "previous_delivery_at" timestamptz NULL,
  "revised_delivery_at" timestamptz NOT NULL,
  "reason" text NOT NULL,
  "revised_by" uuid NOT NULL DEFAULT auth.uid(),
  "revised_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_delivery_revisions_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_delivery_revisions_revised_by_fkey" FOREIGN KEY ("revised_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION
);
-- Create index "vs_job_card_delivery_revisions_card_idx" to table: "vs_job_card_delivery_revisions"
CREATE INDEX "vs_job_card_delivery_revisions_card_idx" ON "vs_job_card_delivery_revisions" ("job_card_id", "revised_at");
-- Set comment to table: "vs_job_card_delivery_revisions"
COMMENT ON TABLE "vs_job_card_delivery_revisions" IS 'Every revision of a job card''s expected delivery, with the reason. Written by vs_revise_job_card_delivery().';
-- Enable row-level security for "vs_job_card_delivery_revisions" table
ALTER TABLE "vs_job_card_delivery_revisions" ENABLE ROW LEVEL SECURITY;
-- Create policy "Delivery revisions readable"
CREATE POLICY "Delivery revisions readable" ON "vs_job_card_delivery_revisions" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
-- Create "vs_job_card_status" function
CREATE FUNCTION "vs_job_card_status" ("p_job_card" uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT status FROM vs_job_cards WHERE id = p_job_card; $$;
-- Create "vs_technicians" table
CREATE TABLE "vs_technicians" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "phone" text NULL,
  "branch_id" uuid NULL,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_technicians_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
-- Enable row-level security for "vs_technicians" table
ALTER TABLE "vs_technicians" ENABLE ROW LEVEL SECURITY;
-- Create "vs_job_card_problems" table
CREATE TABLE "vs_job_card_problems" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "description" text NOT NULL,
  "diagnosis" text NULL,
  "technician_id" uuid NULL,
  "status" text NOT NULL DEFAULT 'open',
  "sort_order" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_problems_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_problems_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_problems_status_check" CHECK (status = ANY (ARRAY['open'::text, 'fixed'::text, 'not_fixed'::text]))
);
-- Create index "vs_job_card_problems_card_idx" to table: "vs_job_card_problems"
CREATE INDEX "vs_job_card_problems_card_idx" ON "vs_job_card_problems" ("job_card_id");
-- Enable row-level security for "vs_job_card_problems" table
ALTER TABLE "vs_job_card_problems" ENABLE ROW LEVEL SECURITY;
-- Create "vs_job_card_labour" table
CREATE TABLE "vs_job_card_labour" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "problem_id" uuid NOT NULL,
  "description" text NOT NULL,
  "hours" numeric NULL,
  "amount" numeric NOT NULL,
  "entered_by" uuid NOT NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_labour_entered_by_fkey" FOREIGN KEY ("entered_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_labour_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_labour_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_labour_amount_check" CHECK (amount >= (0)::numeric),
  CONSTRAINT "vs_job_card_labour_hours_check" CHECK ((hours IS NULL) OR (hours >= (0)::numeric))
);
-- Create index "vs_job_card_labour_card_idx" to table: "vs_job_card_labour"
CREATE INDEX "vs_job_card_labour_card_idx" ON "vs_job_card_labour" ("job_card_id");
-- Enable row-level security for "vs_job_card_labour" table
ALTER TABLE "vs_job_card_labour" ENABLE ROW LEVEL SECURITY;
-- Create policy "Labour edited while completed"
CREATE POLICY "Labour edited while completed" ON "vs_job_card_labour" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('record_job_charges'::text) AND (vs_job_card_status(job_card_id) = 'completed'::text)) WITH CHECK (vehicle_service_can('record_job_charges'::text) AND (vs_job_card_status(job_card_id) = 'completed'::text));
-- Create policy "Labour readable"
CREATE POLICY "Labour readable" ON "vs_job_card_labour" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
-- Create policy "Problems edited while open"
CREATE POLICY "Problems edited while open" ON "vs_job_card_problems" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text) AND (vs_job_card_status(job_card_id) = 'open'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text) AND (vs_job_card_status(job_card_id) = 'open'::text));
-- Create policy "Problems readable"
CREATE POLICY "Problems readable" ON "vs_job_card_problems" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
-- Create "vs_job_card_spares" table
CREATE TABLE "vs_job_card_spares" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "problem_id" uuid NOT NULL,
  "item_id" uuid NOT NULL,
  "location_id" uuid NOT NULL,
  "quantity" integer NOT NULL,
  "unit_price" numeric NOT NULL DEFAULT 0,
  "amount" numeric NULL GENERATED ALWAYS AS ((quantity)::numeric * unit_price) STORED,
  "inventory_transaction_id" uuid NULL,
  "entered_by" uuid NOT NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_spares_entered_by_fkey" FOREIGN KEY ("entered_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_spares_inventory_transaction_id_fkey" FOREIGN KEY ("inventory_transaction_id") REFERENCES "inventory_transactions" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_spares_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_spares_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_spares_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "inventory_locations" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_spares_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_spares_quantity_check" CHECK (quantity > 0),
  CONSTRAINT "vs_job_card_spares_unit_price_check" CHECK (unit_price >= (0)::numeric)
);
-- Create index "vs_job_card_spares_card_idx" to table: "vs_job_card_spares"
CREATE INDEX "vs_job_card_spares_card_idx" ON "vs_job_card_spares" ("job_card_id");
-- Set comment to table: "vs_job_card_spares"
COMMENT ON TABLE "vs_job_card_spares" IS 'Spares used per problem; written only by vs_add_job_card_spare / vs_remove_job_card_spare, which move inventory stock.';
-- Enable row-level security for "vs_job_card_spares" table
ALTER TABLE "vs_job_card_spares" ENABLE ROW LEVEL SECURITY;
-- Create policy "Spares readable"
CREATE POLICY "Spares readable" ON "vs_job_card_spares" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
-- Create "vs_stages" table
CREATE TABLE "vs_stages" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id")
);
-- Create index "vs_stages_name_idx" to table: "vs_stages"
CREATE UNIQUE INDEX "vs_stages_name_idx" ON "vs_stages" ((lower(name)));
-- Enable row-level security for "vs_stages" table
ALTER TABLE "vs_stages" ENABLE ROW LEVEL SECURITY;
-- Create "vs_job_card_stage_logs" table
CREATE TABLE "vs_job_card_stage_logs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "stage_id" uuid NOT NULL,
  "problem_id" uuid NULL,
  "technician_id" uuid NULL,
  "started_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "ended_at" timestamptz NULL,
  "minutes" numeric NULL GENERATED ALWAYS AS (round((EXTRACT(epoch FROM (ended_at - started_at)) / (60)::numeric), 1)) STORED,
  "notes" text NULL,
  "entered_by" uuid NOT NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_stage_logs_entered_by_fkey" FOREIGN KEY ("entered_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_stage_logs_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_stage_logs_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_stage_logs_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "vs_stages" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_stage_logs_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_stage_logs_end_after_start" CHECK ((ended_at IS NULL) OR (ended_at >= started_at))
);
-- Create index "vs_job_card_stage_logs_card_idx" to table: "vs_job_card_stage_logs"
CREATE INDEX "vs_job_card_stage_logs_card_idx" ON "vs_job_card_stage_logs" ("job_card_id", "started_at");
-- Set comment to table: "vs_job_card_stage_logs"
COMMENT ON TABLE "vs_job_card_stage_logs" IS 'Time spent per stage of a job card, with the technician and (optionally) the problem worked on.';
-- Enable row-level security for "vs_job_card_stage_logs" table
ALTER TABLE "vs_job_card_stage_logs" ENABLE ROW LEVEL SECURITY;
-- Create policy "Stage logs edited while open"
CREATE POLICY "Stage logs edited while open" ON "vs_job_card_stage_logs" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text) AND (vs_job_card_status(job_card_id) = 'open'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text) AND (vs_job_card_status(job_card_id) = 'open'::text));
-- Create policy "Stage logs readable"
CREATE POLICY "Stage logs readable" ON "vs_job_card_stage_logs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
-- Create policy "Job cards created by advisors"
CREATE POLICY "Job cards created by advisors" ON "vs_job_cards" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (vehicle_service_can('manage_job_cards'::text) AND (created_by = auth.uid()));
-- Create policy "Job cards readable"
CREATE POLICY "Job cards readable" ON "vs_job_cards" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
-- Create policy "Open job cards edited by advisors"
CREATE POLICY "Open job cards edited by advisors" ON "vs_job_cards" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text) AND (status = 'open'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text) AND (status = 'open'::text));
-- Create policy "Service stages managed"
CREATE POLICY "Service stages managed" ON "vs_stages" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
-- Create policy "Service stages readable"
CREATE POLICY "Service stages readable" ON "vs_stages" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
-- Create policy "Technicians managed"
CREATE POLICY "Technicians managed" ON "vs_technicians" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
-- Create policy "Technicians readable"
CREATE POLICY "Technicians readable" ON "vs_technicians" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
-- Create "vs_job_card_child_matches_problem" function
CREATE FUNCTION "vs_job_card_child_matches_problem" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.problem_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM vs_job_card_problems p WHERE p.id = NEW.problem_id AND p.job_card_id = NEW.job_card_id
  ) THEN
    RAISE EXCEPTION 'The problem does not belong to this job card';
  END IF;
  RETURN NEW;
END;
$$;
-- Create trigger "vs_job_card_labour_problem_check"
CREATE TRIGGER "vs_job_card_labour_problem_check" BEFORE INSERT OR UPDATE ON "vs_job_card_labour" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_child_matches_problem"();
-- Create "vs_job_card_problems_before_delete" function
CREATE FUNCTION "vs_job_card_problems_before_delete" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM vs_job_card_spares WHERE problem_id = OLD.id) THEN
    RAISE EXCEPTION 'Remove the spares of this problem before deleting it';
  END IF;
  RETURN OLD;
END;
$$;
-- Create trigger "vs_job_card_problems_before_delete"
CREATE TRIGGER "vs_job_card_problems_before_delete" BEFORE DELETE ON "vs_job_card_problems" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_problems_before_delete"();
-- Create trigger "vs_job_card_spares_problem_check"
CREATE TRIGGER "vs_job_card_spares_problem_check" BEFORE INSERT OR UPDATE ON "vs_job_card_spares" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_child_matches_problem"();
-- Create trigger "vs_job_card_stage_logs_problem_check"
CREATE TRIGGER "vs_job_card_stage_logs_problem_check" BEFORE INSERT OR UPDATE ON "vs_job_card_stage_logs" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_child_matches_problem"();
-- Create "vs_job_cards_before_insert" function
CREATE FUNCTION "vs_job_cards_before_insert" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.job_card_no IS NULL OR NEW.job_card_no = '' THEN
    NEW.job_card_no := 'JC-' || to_char(timezone('utc', now()), 'YYYY') || '-' || lpad(nextval('vs_job_card_no_seq')::TEXT, 4, '0');
  END IF;
  NEW.status := 'open';
  NEW.vehicle_reg_no := upper(trim(NEW.vehicle_reg_no));
  RETURN NEW;
END;
$$;
-- Create trigger "vs_job_cards_before_insert"
CREATE TRIGGER "vs_job_cards_before_insert" BEFORE INSERT ON "vs_job_cards" FOR EACH ROW EXECUTE FUNCTION "vs_job_cards_before_insert"();
-- Create "vs_job_cards_before_update" function
CREATE FUNCTION "vs_job_cards_before_update" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('vehicle_service.status_change', TRUE) IS DISTINCT FROM 'on' THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.completed_at IS DISTINCT FROM OLD.completed_at OR NEW.completed_by IS DISTINCT FROM OLD.completed_by
       OR NEW.closed_at IS DISTINCT FROM OLD.closed_at OR NEW.closed_by IS DISTINCT FROM OLD.closed_by
       OR NEW.job_card_no IS DISTINCT FROM OLD.job_card_no OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'Use complete / close / reopen to change the status of a job card';
    END IF;
    IF NEW.revised_delivery_at IS DISTINCT FROM OLD.revised_delivery_at THEN
      RAISE EXCEPTION 'Use "Revise delivery date" to change the revised delivery date';
    END IF;
    IF NEW.delivered_at IS DISTINCT FROM OLD.delivered_at OR NEW.delivered_by IS DISTINCT FROM OLD.delivered_by THEN
      RAISE EXCEPTION 'Use "Record delivery" to set when the vehicle was delivered';
    END IF;
    IF NEW.expected_delivery_at IS DISTINCT FROM OLD.expected_delivery_at
       AND EXISTS (SELECT 1 FROM vs_job_card_delivery_revisions r WHERE r.job_card_id = OLD.id) THEN
      RAISE EXCEPTION 'The expected delivery date has been revised; use "Revise delivery date" instead';
    END IF;
  END IF;
  NEW.vehicle_reg_no := upper(trim(NEW.vehicle_reg_no));
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;
-- Create trigger "vs_job_cards_before_update"
CREATE TRIGGER "vs_job_cards_before_update" BEFORE UPDATE ON "vs_job_cards" FOR EACH ROW EXECUTE FUNCTION "vs_job_cards_before_update"();
-- Create "vs_add_job_card_spare" function
CREATE FUNCTION "vs_add_job_card_spare" ("p_problem" uuid, "p_item" uuid, "p_location" uuid, "p_quantity" integer, "p_unit_price" numeric DEFAULT NULL::numeric) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  location_branch UUID;
  on_hand NUMERIC;
  price NUMERIC;
  tx_id UUID;
  spare_id UUID;
BEGIN
  IF NOT vehicle_service_can('record_job_charges') THEN
    RAISE EXCEPTION 'You are not allowed to record spares';
  END IF;
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be at least 1';
  END IF;

  SELECT jc.* INTO card FROM vs_job_cards jc
    JOIN vs_job_card_problems p ON p.job_card_id = jc.id
    WHERE p.id = p_problem
    FOR UPDATE OF jc;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Problem not found'; END IF;
  IF card.status <> 'completed' THEN
    RAISE EXCEPTION 'Spares can be recorded only after the job card is completed (it is %)', card.status;
  END IF;

  SELECT branch_id INTO location_branch FROM inventory_locations WHERE id = p_location;
  IF NOT FOUND THEN RAISE EXCEPTION 'Stock location not found'; END IF;
  IF card.branch_id IS NOT NULL AND location_branch IS DISTINCT FROM card.branch_id THEN
    RAISE EXCEPTION 'Take spares from a stock location of the job card''s branch';
  END IF;

  SELECT COALESCE(quantity, 0) INTO on_hand FROM inventory_stock_levels
    WHERE item_id = p_item AND location_id = p_location FOR UPDATE;
  IF COALESCE(on_hand, 0) < p_quantity THEN
    RAISE EXCEPTION 'Not enough stock: % on hand at this location, % needed', COALESCE(on_hand, 0), p_quantity;
  END IF;

  SELECT COALESCE(p_unit_price, selling_price, 0) INTO price FROM inventory_items WHERE id = p_item;
  IF NOT FOUND THEN RAISE EXCEPTION 'Inventory item not found'; END IF;

  INSERT INTO inventory_transactions (item_id, transaction_type, quantity, unit_price, reference_number, reference_type,
                                      notes, created_by, branch_id, location_id)
  VALUES (p_item, 'out', p_quantity, price, card.job_card_no, 'job_card',
          'Spare used on job card ' || card.job_card_no, auth.uid(), location_branch, p_location)
  RETURNING id INTO tx_id;

  INSERT INTO vs_job_card_spares (job_card_id, problem_id, item_id, location_id, quantity, unit_price, inventory_transaction_id, entered_by)
  VALUES (card.id, p_problem, p_item, p_location, p_quantity, price, tx_id, auth.uid())
  RETURNING id INTO spare_id;

  RETURN spare_id;
END;
$$;
-- Create "vs_close_job_card" function
CREATE FUNCTION "vs_close_job_card" ("p_job_card" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  current_status TEXT;
BEGIN
  IF NOT vehicle_service_can('record_job_charges') THEN
    RAISE EXCEPTION 'You are not allowed to close job cards';
  END IF;
  SELECT status INTO current_status FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF current_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF current_status <> 'completed' THEN RAISE EXCEPTION 'Only a completed job card can be closed (it is %)', current_status; END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET status = 'closed', closed_at = timezone('utc', now()), closed_by = auth.uid()
    WHERE id = p_job_card;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
-- Create "vs_complete_job_card" function
CREATE FUNCTION "vs_complete_job_card" ("p_job_card" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  current_status TEXT;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to complete job cards';
  END IF;
  SELECT status INTO current_status FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF current_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF current_status <> 'open' THEN RAISE EXCEPTION 'Only an open job card can be completed (it is %)', current_status; END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_job_card_problems WHERE job_card_id = p_job_card) THEN
    RAISE EXCEPTION 'Add at least one problem before completing the job card';
  END IF;
  IF EXISTS (SELECT 1 FROM vs_job_card_stage_logs WHERE job_card_id = p_job_card AND ended_at IS NULL) THEN
    RAISE EXCEPTION 'Stop the running stage before completing the job card';
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET status = 'completed', completed_at = timezone('utc', now()), completed_by = auth.uid()
    WHERE id = p_job_card;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
-- Create "vs_record_job_card_delivery" function
CREATE FUNCTION "vs_record_job_card_delivery" ("p_job_card" uuid, "p_delivered_at" timestamptz) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to record deliveries';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.status = 'open' THEN RAISE EXCEPTION 'Mark the job card completed before recording the delivery'; END IF;
  IF p_delivered_at IS NOT NULL AND p_delivered_at < card.received_at THEN
    RAISE EXCEPTION 'The delivery cannot be before the vehicle was received';
  END IF;
  IF p_delivered_at IS NOT NULL AND p_delivered_at > timezone('utc', now()) + INTERVAL '5 minutes' THEN
    RAISE EXCEPTION 'The delivery cannot be in the future';
  END IF;

  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards
     SET delivered_at = p_delivered_at,
         delivered_by = CASE WHEN p_delivered_at IS NULL THEN NULL ELSE auth.uid() END
   WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
-- Create "vs_remove_job_card_spare" function
CREATE FUNCTION "vs_remove_job_card_spare" ("p_spare" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  spare vs_job_card_spares%ROWTYPE;
  card vs_job_cards%ROWTYPE;
  location_branch UUID;
BEGIN
  IF NOT vehicle_service_can('record_job_charges') THEN
    RAISE EXCEPTION 'You are not allowed to remove spares';
  END IF;
  SELECT * INTO spare FROM vs_job_card_spares WHERE id = p_spare;
  IF spare.id IS NULL THEN RAISE EXCEPTION 'Spare not found'; END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = spare.job_card_id FOR UPDATE;
  IF card.status <> 'completed' THEN
    RAISE EXCEPTION 'Spares can be changed only while the job card is completed (it is %)', card.status;
  END IF;
  SELECT branch_id INTO location_branch FROM inventory_locations WHERE id = spare.location_id;

  INSERT INTO inventory_transactions (item_id, transaction_type, quantity, unit_price, reference_number, reference_type,
                                      notes, created_by, branch_id, location_id)
  -- No unit_price: a priced "in" would add a purchase cost layer (update_cost_layers_on_purchase,
  -- migration 10) at the selling price. The "out" consumed no cost layer, so the return adds none.
  VALUES (spare.item_id, 'in', spare.quantity, NULL, card.job_card_no, 'job_card',
          'Spare removed from job card ' || card.job_card_no || ' (returned to stock)', auth.uid(), location_branch, spare.location_id);

  DELETE FROM vs_job_card_spares WHERE id = p_spare;
END;
$$;
-- Create "vs_reopen_job_card" function
CREATE FUNCTION "vs_reopen_job_card" ("p_job_card" uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  current_status TEXT;
  new_status TEXT;
BEGIN
  IF NOT is_current_user_admin() THEN
    RAISE EXCEPTION 'Only an administrator can reopen a job card';
  END IF;
  SELECT status INTO current_status FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF current_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  new_status := CASE current_status WHEN 'closed' THEN 'completed' WHEN 'completed' THEN 'open' END;
  IF new_status IS NULL THEN RAISE EXCEPTION 'The job card is already open'; END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  IF new_status = 'completed' THEN
    UPDATE vs_job_cards SET status = 'completed', closed_at = NULL, closed_by = NULL WHERE id = p_job_card;
  ELSE
    UPDATE vs_job_cards SET status = 'open', completed_at = NULL, completed_by = NULL WHERE id = p_job_card;
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
  RETURN new_status;
END;
$$;
-- Create "vs_revise_job_card_delivery" function
CREATE FUNCTION "vs_revise_job_card_delivery" ("p_job_card" uuid, "p_revised_at" timestamptz, "p_reason" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to revise delivery dates';
  END IF;
  IF p_revised_at IS NULL THEN RAISE EXCEPTION 'Enter the revised delivery date'; END IF;
  IF p_reason IS NULL OR trim(p_reason) = '' THEN RAISE EXCEPTION 'Enter the reason for the revision'; END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.delivered_at IS NOT NULL THEN RAISE EXCEPTION 'The vehicle has already been delivered'; END IF;
  IF card.status = 'closed' THEN RAISE EXCEPTION 'The job card is closed'; END IF;
  IF card.expected_delivery_at IS NULL THEN
    RAISE EXCEPTION 'Set the expected delivery date first (edit the job card details)';
  END IF;
  IF p_revised_at = COALESCE(card.revised_delivery_at, card.expected_delivery_at) THEN
    RAISE EXCEPTION 'The revised date is the same as the current one';
  END IF;

  INSERT INTO vs_job_card_delivery_revisions (job_card_id, previous_delivery_at, revised_delivery_at, reason, revised_by)
  VALUES (card.id, COALESCE(card.revised_delivery_at, card.expected_delivery_at), p_revised_at, trim(p_reason), auth.uid());

  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET revised_delivery_at = p_revised_at WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
-- ---------------------------------------------------------------------------------------
-- Written by hand (Atlas does not write data or privileges; see database/README.md).
-- From numbered files 26 and 27 (KAN-58), which were never run on the hosted project.

-- Role and permissions
INSERT INTO role_catalog (role, label, description)
VALUES ('service_advisor', 'Service Advisor', 'Creates vehicle service job cards, records problems, stages and technicians.')
ON CONFLICT (role) DO NOTHING;

INSERT INTO role_permissions (role, permission, resource, description) VALUES
  ('admin',           'manage_job_cards',     'vehicle_service', 'Create job cards; record problems, stages and technicians'),
  ('service_advisor', 'manage_job_cards',     'vehicle_service', 'Create job cards; record problems, stages and technicians'),
  ('admin',           'record_job_charges',   'vehicle_service', 'Record spares and labour of completed job cards; close them'),
  ('accountant',      'record_job_charges',   'vehicle_service', 'Record spares and labour of completed job cards; close them'),
  ('admin',           'view_job_cards',       'vehicle_service', 'View vehicle service job cards'),
  ('service_advisor', 'view_job_cards',       'vehicle_service', 'View vehicle service job cards'),
  ('accountant',      'view_job_cards',       'vehicle_service', 'View vehicle service job cards'),
  ('admin',           'manage_service_setup', 'vehicle_service', 'Maintain service stages and technicians')
ON CONFLICT (role, permission, resource) DO NOTHING;

-- Default service stages (admins can rename, reorder or deactivate them)
INSERT INTO vs_stages (name, sort_order) VALUES
  ('Received', 10),
  ('Diagnosis', 20),
  ('Estimate approval', 30),
  ('Repair', 40),
  ('Testing/QC', 50),
  ('Ready for delivery', 60),
  ('Delivered', 70)
ON CONFLICT (lower(name)) DO NOTHING;

-- Privileges: helpers callable by signed-in users; status / spare / delivery RPCs only by
-- signed-in users (they check the permission themselves).
REVOKE EXECUTE ON FUNCTION vehicle_service_can(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION vs_job_card_status(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION vs_complete_job_card(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION vs_close_job_card(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION vs_reopen_job_card(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION vs_add_job_card_spare(uuid, uuid, uuid, integer, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION vs_remove_job_card_spare(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION vs_revise_job_card_delivery(uuid, timestamptz, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION vs_record_job_card_delivery(uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vehicle_service_can(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION vs_job_card_status(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION vs_complete_job_card(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION vs_close_job_card(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION vs_reopen_job_card(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION vs_add_job_card_spare(uuid, uuid, uuid, integer, numeric) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION vs_remove_job_card_spare(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION vs_revise_job_card_delivery(uuid, timestamptz, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION vs_record_job_card_delivery(uuid, timestamptz) TO authenticated, service_role;

-- ============================================
-- Migration: Vehicle service - job cards
-- ============================================
-- Version: 26
-- Purpose:
--   Workshop job cards: the stages a vehicle goes through (how long each took and which
--   technician worked on it), the problems reported, and - after completion - the spares
--   used and labour charged per problem.
--
--   Who does what:
--     * Service advisor (new role "service_advisor"): creates job cards, adds problems,
--       logs stages, marks the job card completed.
--     * Accounts (role "accountant"): after completion, adds spares (taken from Inventory,
--       branch stock goes down) and labour per problem, then closes the job card.
--     * Admin: everything, plus the stage list and the technician list.
--
--   Status: open -> completed -> closed.
--     open       service advisor edits details, problems and stage logs
--     completed  accounts add spares and labour (service entries are read-only)
--     closed     read-only for everyone
--   An admin can reopen a completed job card (back to open) or a closed one (back to completed).
--
--   Spares are added and removed only through add_job_card_spare / remove_job_card_spare:
--   they post an "out" / reversing "in" row in inventory_transactions (reference_type
--   'job_card'), and the existing apply_inventory_transaction trigger moves the stock.
--
-- Instructions: Supabase Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Safe to run more than once. Requires migrations 15-17 and 19.
-- ============================================

-- 1. Role and permissions ------------------------------------------------------------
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

-- Admin, or any of the caller's roles has the permission.
CREATE OR REPLACE FUNCTION vehicle_service_can(p_permission TEXT)
RETURNS BOOLEAN AS $$
  SELECT is_current_user_admin() OR current_user_has_any_permission(p_permission, 'vehicle_service');
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

GRANT EXECUTE ON FUNCTION vehicle_service_can(TEXT) TO authenticated;

-- 2. Set-up: stages and technicians --------------------------------------------------
CREATE TABLE IF NOT EXISTS service_stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);
CREATE UNIQUE INDEX IF NOT EXISTS service_stages_name_idx ON service_stages (lower(name));

INSERT INTO service_stages (name, sort_order) VALUES
  ('Received', 10),
  ('Diagnosis', 20),
  ('Estimate approval', 30),
  ('Repair', 40),
  ('Testing/QC', 50),
  ('Ready for delivery', 60),
  ('Delivered', 70)
ON CONFLICT (lower(name)) DO NOTHING;

CREATE TABLE IF NOT EXISTS service_technicians (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  phone TEXT,
  branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 3. Job cards -----------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS job_card_no_seq;

CREATE TABLE IF NOT EXISTS job_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_card_no TEXT UNIQUE,
  branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
  customer_contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT,
  vehicle_reg_no TEXT NOT NULL,
  vehicle_make_model TEXT,
  odometer_km NUMERIC,
  received_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  promised_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed', 'closed')),
  notes TEXT,
  completed_at TIMESTAMPTZ,
  completed_by UUID REFERENCES auth.users(id),
  closed_at TIMESTAMPTZ,
  closed_by UUID REFERENCES auth.users(id),
  created_by UUID NOT NULL REFERENCES auth.users(id) DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);
CREATE INDEX IF NOT EXISTS job_cards_status_idx ON job_cards (status, received_at DESC);
CREATE INDEX IF NOT EXISTS job_cards_reg_idx ON job_cards (upper(vehicle_reg_no));

-- Number JC-YYYY-0001 (the running number does not restart each year).
CREATE OR REPLACE FUNCTION job_cards_before_insert()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.job_card_no IS NULL OR NEW.job_card_no = '' THEN
    NEW.job_card_no := 'JC-' || to_char(timezone('utc', now()), 'YYYY') || '-' || lpad(nextval('job_card_no_seq')::TEXT, 4, '0');
  END IF;
  NEW.status := 'open';
  NEW.vehicle_reg_no := upper(trim(NEW.vehicle_reg_no));
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS job_cards_before_insert ON job_cards;
CREATE TRIGGER job_cards_before_insert BEFORE INSERT ON job_cards
  FOR EACH ROW EXECUTE FUNCTION job_cards_before_insert();

-- Direct updates may only change the details of an open card; status changes go through the RPCs.
CREATE OR REPLACE FUNCTION job_cards_before_update()
RETURNS TRIGGER AS $$
BEGIN
  IF current_setting('vehicle_service.status_change', TRUE) IS DISTINCT FROM 'on' THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.completed_at IS DISTINCT FROM OLD.completed_at OR NEW.completed_by IS DISTINCT FROM OLD.completed_by
       OR NEW.closed_at IS DISTINCT FROM OLD.closed_at OR NEW.closed_by IS DISTINCT FROM OLD.closed_by
       OR NEW.job_card_no IS DISTINCT FROM OLD.job_card_no OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'Use complete / close / reopen to change the status of a job card';
    END IF;
  END IF;
  NEW.vehicle_reg_no := upper(trim(NEW.vehicle_reg_no));
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS job_cards_before_update ON job_cards;
CREATE TRIGGER job_cards_before_update BEFORE UPDATE ON job_cards
  FOR EACH ROW EXECUTE FUNCTION job_cards_before_update();

CREATE TABLE IF NOT EXISTS job_card_problems (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_card_id UUID NOT NULL REFERENCES job_cards(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  diagnosis TEXT,
  technician_id UUID REFERENCES service_technicians(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'fixed', 'not_fixed')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);
CREATE INDEX IF NOT EXISTS job_card_problems_card_idx ON job_card_problems (job_card_id);

CREATE TABLE IF NOT EXISTS job_card_stage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_card_id UUID NOT NULL REFERENCES job_cards(id) ON DELETE CASCADE,
  stage_id UUID NOT NULL REFERENCES service_stages(id),
  problem_id UUID REFERENCES job_card_problems(id) ON DELETE SET NULL,
  technician_id UUID REFERENCES service_technicians(id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  ended_at TIMESTAMPTZ,
  minutes NUMERIC GENERATED ALWAYS AS (round((EXTRACT(EPOCH FROM (ended_at - started_at)) / 60)::NUMERIC, 1)) STORED,
  notes TEXT,
  entered_by UUID NOT NULL REFERENCES auth.users(id) DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT job_card_stage_logs_end_after_start CHECK (ended_at IS NULL OR ended_at >= started_at)
);
CREATE INDEX IF NOT EXISTS job_card_stage_logs_card_idx ON job_card_stage_logs (job_card_id, started_at);

CREATE TABLE IF NOT EXISTS job_card_spares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_card_id UUID NOT NULL REFERENCES job_cards(id) ON DELETE CASCADE,
  problem_id UUID NOT NULL REFERENCES job_card_problems(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES inventory_items(id),
  location_id UUID NOT NULL REFERENCES inventory_locations(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  amount NUMERIC GENERATED ALWAYS AS (quantity * unit_price) STORED,
  inventory_transaction_id UUID REFERENCES inventory_transactions(id),
  entered_by UUID NOT NULL REFERENCES auth.users(id) DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);
CREATE INDEX IF NOT EXISTS job_card_spares_card_idx ON job_card_spares (job_card_id);

CREATE TABLE IF NOT EXISTS job_card_labour (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_card_id UUID NOT NULL REFERENCES job_cards(id) ON DELETE CASCADE,
  problem_id UUID NOT NULL REFERENCES job_card_problems(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  hours NUMERIC CHECK (hours IS NULL OR hours >= 0),
  amount NUMERIC NOT NULL CHECK (amount >= 0),
  entered_by UUID NOT NULL REFERENCES auth.users(id) DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);
CREATE INDEX IF NOT EXISTS job_card_labour_card_idx ON job_card_labour (job_card_id);

-- A problem, stage log or charge must belong to the same job card as its problem.
CREATE OR REPLACE FUNCTION job_card_child_matches_problem()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.problem_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM job_card_problems p WHERE p.id = NEW.problem_id AND p.job_card_id = NEW.job_card_id
  ) THEN
    RAISE EXCEPTION 'The problem does not belong to this job card';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS job_card_stage_logs_problem_check ON job_card_stage_logs;
CREATE TRIGGER job_card_stage_logs_problem_check BEFORE INSERT OR UPDATE ON job_card_stage_logs
  FOR EACH ROW EXECUTE FUNCTION job_card_child_matches_problem();
DROP TRIGGER IF EXISTS job_card_spares_problem_check ON job_card_spares;
CREATE TRIGGER job_card_spares_problem_check BEFORE INSERT OR UPDATE ON job_card_spares
  FOR EACH ROW EXECUTE FUNCTION job_card_child_matches_problem();
DROP TRIGGER IF EXISTS job_card_labour_problem_check ON job_card_labour;
CREATE TRIGGER job_card_labour_problem_check BEFORE INSERT OR UPDATE ON job_card_labour
  FOR EACH ROW EXECUTE FUNCTION job_card_child_matches_problem();

-- A problem with spares cannot be deleted (after an admin reopens the card): the cascade would
-- drop the spares without putting their stock back. Remove the spares first.
CREATE OR REPLACE FUNCTION job_card_problems_before_delete()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM job_card_spares WHERE problem_id = OLD.id) THEN
    RAISE EXCEPTION 'Remove the spares of this problem before deleting it';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS job_card_problems_before_delete ON job_card_problems;
CREATE TRIGGER job_card_problems_before_delete BEFORE DELETE ON job_card_problems
  FOR EACH ROW EXECUTE FUNCTION job_card_problems_before_delete();

-- Status of a job card, read past RLS (used by the policies below).
CREATE OR REPLACE FUNCTION job_card_status(p_job_card UUID)
RETURNS TEXT AS $$
  SELECT status FROM job_cards WHERE id = p_job_card;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

GRANT EXECUTE ON FUNCTION job_card_status(UUID) TO authenticated;

-- 4. Row level security ------------------------------------------------------------
ALTER TABLE service_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_technicians ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_card_problems ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_card_stage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_card_spares ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_card_labour ENABLE ROW LEVEL SECURITY;

-- Set-up lists: everyone in the module reads them, admins maintain them.
DROP POLICY IF EXISTS "Service stages readable" ON service_stages;
DROP POLICY IF EXISTS "Service stages managed" ON service_stages;
CREATE POLICY "Service stages readable" ON service_stages
  FOR SELECT USING (vehicle_service_can('view_job_cards'));
CREATE POLICY "Service stages managed" ON service_stages
  FOR ALL USING (vehicle_service_can('manage_service_setup'))
  WITH CHECK (vehicle_service_can('manage_service_setup'));

DROP POLICY IF EXISTS "Technicians readable" ON service_technicians;
DROP POLICY IF EXISTS "Technicians managed" ON service_technicians;
CREATE POLICY "Technicians readable" ON service_technicians
  FOR SELECT USING (vehicle_service_can('view_job_cards'));
CREATE POLICY "Technicians managed" ON service_technicians
  FOR ALL USING (vehicle_service_can('manage_service_setup'))
  WITH CHECK (vehicle_service_can('manage_service_setup'));

-- Job cards: no DELETE policy (an audit trail).
DROP POLICY IF EXISTS "Job cards readable" ON job_cards;
DROP POLICY IF EXISTS "Job cards created by advisors" ON job_cards;
DROP POLICY IF EXISTS "Open job cards edited by advisors" ON job_cards;
CREATE POLICY "Job cards readable" ON job_cards
  FOR SELECT USING (vehicle_service_can('view_job_cards'));
CREATE POLICY "Job cards created by advisors" ON job_cards
  FOR INSERT WITH CHECK (vehicle_service_can('manage_job_cards') AND created_by = auth.uid());
CREATE POLICY "Open job cards edited by advisors" ON job_cards
  FOR UPDATE USING (vehicle_service_can('manage_job_cards') AND status = 'open')
  WITH CHECK (vehicle_service_can('manage_job_cards') AND status = 'open');

-- Problems and stage logs: advisors, while the card is open.
DROP POLICY IF EXISTS "Problems readable" ON job_card_problems;
DROP POLICY IF EXISTS "Problems edited while open" ON job_card_problems;
CREATE POLICY "Problems readable" ON job_card_problems
  FOR SELECT USING (vehicle_service_can('view_job_cards'));
CREATE POLICY "Problems edited while open" ON job_card_problems
  FOR ALL USING (vehicle_service_can('manage_job_cards') AND job_card_status(job_card_id) = 'open')
  WITH CHECK (vehicle_service_can('manage_job_cards') AND job_card_status(job_card_id) = 'open');

DROP POLICY IF EXISTS "Stage logs readable" ON job_card_stage_logs;
DROP POLICY IF EXISTS "Stage logs edited while open" ON job_card_stage_logs;
CREATE POLICY "Stage logs readable" ON job_card_stage_logs
  FOR SELECT USING (vehicle_service_can('view_job_cards'));
CREATE POLICY "Stage logs edited while open" ON job_card_stage_logs
  FOR ALL USING (vehicle_service_can('manage_job_cards') AND job_card_status(job_card_id) = 'open')
  WITH CHECK (vehicle_service_can('manage_job_cards') AND job_card_status(job_card_id) = 'open');

-- Spares: read only here; written by add_job_card_spare / remove_job_card_spare.
DROP POLICY IF EXISTS "Spares readable" ON job_card_spares;
CREATE POLICY "Spares readable" ON job_card_spares
  FOR SELECT USING (vehicle_service_can('view_job_cards'));

-- Labour: accounts, while the card is completed.
DROP POLICY IF EXISTS "Labour readable" ON job_card_labour;
DROP POLICY IF EXISTS "Labour edited while completed" ON job_card_labour;
CREATE POLICY "Labour readable" ON job_card_labour
  FOR SELECT USING (vehicle_service_can('view_job_cards'));
CREATE POLICY "Labour edited while completed" ON job_card_labour
  FOR ALL USING (vehicle_service_can('record_job_charges') AND job_card_status(job_card_id) = 'completed')
  WITH CHECK (vehicle_service_can('record_job_charges') AND job_card_status(job_card_id) = 'completed');

-- 5. Status changes --------------------------------------------------------------------
-- Advisor: open -> completed. Needs at least one problem and no stage still running.
CREATE OR REPLACE FUNCTION complete_job_card(p_job_card UUID)
RETURNS VOID AS $$
DECLARE
  current_status TEXT;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to complete job cards';
  END IF;
  SELECT status INTO current_status FROM job_cards WHERE id = p_job_card FOR UPDATE;
  IF current_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF current_status <> 'open' THEN RAISE EXCEPTION 'Only an open job card can be completed (it is %)', current_status; END IF;
  IF NOT EXISTS (SELECT 1 FROM job_card_problems WHERE job_card_id = p_job_card) THEN
    RAISE EXCEPTION 'Add at least one problem before completing the job card';
  END IF;
  IF EXISTS (SELECT 1 FROM job_card_stage_logs WHERE job_card_id = p_job_card AND ended_at IS NULL) THEN
    RAISE EXCEPTION 'Stop the running stage before completing the job card';
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE job_cards SET status = 'completed', completed_at = timezone('utc', now()), completed_by = auth.uid()
    WHERE id = p_job_card;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Accounts: completed -> closed. Read-only afterwards.
CREATE OR REPLACE FUNCTION close_job_card(p_job_card UUID)
RETURNS VOID AS $$
DECLARE
  current_status TEXT;
BEGIN
  IF NOT vehicle_service_can('record_job_charges') THEN
    RAISE EXCEPTION 'You are not allowed to close job cards';
  END IF;
  SELECT status INTO current_status FROM job_cards WHERE id = p_job_card FOR UPDATE;
  IF current_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF current_status <> 'completed' THEN RAISE EXCEPTION 'Only a completed job card can be closed (it is %)', current_status; END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE job_cards SET status = 'closed', closed_at = timezone('utc', now()), closed_by = auth.uid()
    WHERE id = p_job_card;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Admin: one step back (closed -> completed, completed -> open). Charges stay.
CREATE OR REPLACE FUNCTION reopen_job_card(p_job_card UUID)
RETURNS TEXT AS $$
DECLARE
  current_status TEXT;
  new_status TEXT;
BEGIN
  IF NOT is_current_user_admin() THEN
    RAISE EXCEPTION 'Only an administrator can reopen a job card';
  END IF;
  SELECT status INTO current_status FROM job_cards WHERE id = p_job_card FOR UPDATE;
  IF current_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  new_status := CASE current_status WHEN 'closed' THEN 'completed' WHEN 'completed' THEN 'open' END;
  IF new_status IS NULL THEN RAISE EXCEPTION 'The job card is already open'; END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  IF new_status = 'completed' THEN
    UPDATE job_cards SET status = 'completed', closed_at = NULL, closed_by = NULL WHERE id = p_job_card;
  ELSE
    UPDATE job_cards SET status = 'open', completed_at = NULL, completed_by = NULL WHERE id = p_job_card;
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
  RETURN new_status;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 6. Spares (stock moves with them) -------------------------------------------------------
CREATE OR REPLACE FUNCTION add_job_card_spare(
  p_problem UUID, p_item UUID, p_location UUID, p_quantity INTEGER, p_unit_price NUMERIC DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
  card job_cards%ROWTYPE;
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

  SELECT jc.* INTO card FROM job_cards jc
    JOIN job_card_problems p ON p.job_card_id = jc.id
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

  INSERT INTO job_card_spares (job_card_id, problem_id, item_id, location_id, quantity, unit_price, inventory_transaction_id, entered_by)
  VALUES (card.id, p_problem, p_item, p_location, p_quantity, price, tx_id, auth.uid())
  RETURNING id INTO spare_id;

  RETURN spare_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Removes a spare and puts the stock back (a reversing "in" transaction).
CREATE OR REPLACE FUNCTION remove_job_card_spare(p_spare UUID)
RETURNS VOID AS $$
DECLARE
  spare job_card_spares%ROWTYPE;
  card job_cards%ROWTYPE;
  location_branch UUID;
BEGIN
  IF NOT vehicle_service_can('record_job_charges') THEN
    RAISE EXCEPTION 'You are not allowed to remove spares';
  END IF;
  SELECT * INTO spare FROM job_card_spares WHERE id = p_spare;
  IF spare.id IS NULL THEN RAISE EXCEPTION 'Spare not found'; END IF;
  SELECT * INTO card FROM job_cards WHERE id = spare.job_card_id FOR UPDATE;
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

  DELETE FROM job_card_spares WHERE id = p_spare;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION complete_job_card(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION close_job_card(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION reopen_job_card(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION add_job_card_spare(UUID, UUID, UUID, INTEGER, NUMERIC) FROM PUBLIC;
REVOKE ALL ON FUNCTION remove_job_card_spare(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION complete_job_card(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION close_job_card(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION reopen_job_card(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION add_job_card_spare(UUID, UUID, UUID, INTEGER, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION remove_job_card_spare(UUID) TO authenticated;

COMMENT ON TABLE job_cards IS 'Vehicle service job cards: open (advisor) -> completed (accounts add charges) -> closed (read-only). Never deleted.';
COMMENT ON TABLE job_card_stage_logs IS 'Time spent per stage of a job card, with the technician and (optionally) the problem worked on.';
COMMENT ON TABLE job_card_spares IS 'Spares used per problem; written only by add_job_card_spare / remove_job_card_spare, which move inventory stock.';

SELECT 'vehicle service ready' AS status;

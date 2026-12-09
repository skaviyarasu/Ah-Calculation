-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/inventory_items.sql
-- atlas:import ../tables/inventory_locations.sql
-- atlas:import ../tables/inventory_stock_levels.sql
-- atlas:import ../tables/inventory_transactions.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_card_spares.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_add_job_card_spare" function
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

-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/inventory_locations.sql
-- atlas:import ../tables/inventory_transactions.sql
-- atlas:import ../tables/vs_job_card_spares.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_remove_job_card_spare" function
CREATE FUNCTION "vs_remove_job_card_spare" ("p_spare" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  spare vs_job_card_spares%ROWTYPE;
  card vs_job_cards%ROWTYPE;
  location_branch UUID;
BEGIN
  SELECT * INTO spare FROM vs_job_card_spares WHERE id = p_spare;
  IF spare.id IS NULL THEN RAISE EXCEPTION 'Spare not found'; END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = spare.job_card_id FOR UPDATE;
  IF card.status = 'completed' THEN
    IF NOT vehicle_service_can('record_job_charges') THEN RAISE EXCEPTION 'You are not allowed to remove spares'; END IF;
  ELSIF card.status = 'open' AND card.phase NOT IN ('inspection', 'quotation') THEN
    IF NOT (vehicle_service_can('manage_job_cards') OR vehicle_service_can('record_job_charges')) THEN
      RAISE EXCEPTION 'You are not allowed to remove spares';
    END IF;
  ELSE
    RAISE EXCEPTION 'Spares can be changed only during the work or while the job card is completed (it is %)', card.status;
  END IF;

  IF spare.inventory_transaction_id IS NOT NULL THEN
    SELECT branch_id INTO location_branch FROM inventory_locations WHERE id = spare.location_id;
    INSERT INTO inventory_transactions (item_id, transaction_type, quantity, unit_price, reference_number, reference_type,
                                        notes, created_by, branch_id, location_id)
    -- No unit_price: a priced "in" would add a purchase cost layer (update_cost_layers_on_purchase,
    -- migration 10) at the selling price. The "out" consumed no cost layer, so the return adds none.
    VALUES (spare.item_id, 'in', spare.quantity, NULL, card.job_card_no, 'job_card',
            'Spare removed from job card ' || card.job_card_no || ' (returned to stock)', auth.uid(), location_branch, spare.location_id);
  END IF;

  DELETE FROM vs_job_card_spares WHERE id = p_spare;
END;
$$;

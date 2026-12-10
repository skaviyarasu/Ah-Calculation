-- KAN-94: free-text spares. The service module runs standalone from inventory for now:
-- a spare is a description, an optional part number, a quantity and a unit price.
-- Adding one no longer checks or moves stock. The inventory columns stay (optional) so
-- inventory can be connected again later; spares added from inventory before this change
-- keep their link and still return their stock when removed.

-- modify "vs_job_card_spares" table
ALTER TABLE "vs_job_card_spares"
  ADD COLUMN "description" text NULL,
  ADD COLUMN "part_no" text NULL,
  ALTER COLUMN "item_id" DROP NOT NULL,
  ALTER COLUMN "location_id" DROP NOT NULL;

-- Existing spares take their inventory item's name as their description.
UPDATE vs_job_card_spares s SET description = i.item_name
  FROM inventory_items i
  WHERE i.id = s.item_id AND s.description IS NULL;
UPDATE vs_job_card_spares SET description = 'Spare' WHERE description IS NULL OR btrim(description) = '';

ALTER TABLE "vs_job_card_spares"
  ALTER COLUMN "description" SET NOT NULL,
  ADD CONSTRAINT "vs_job_card_spares_description_check" CHECK (btrim(description) <> ''::text),
  ADD CONSTRAINT "vs_job_card_spares_stock_link_check" CHECK (((item_id IS NULL) AND (location_id IS NULL) AND (inventory_transaction_id IS NULL)) OR ((item_id IS NOT NULL) AND (location_id IS NOT NULL)));
COMMENT ON TABLE "vs_job_card_spares" IS 'Spares used per problem; written only by vs_add_job_card_spare / vs_remove_job_card_spare. Free text; item_id/location_id are set only on spares taken from inventory before KAN-94.';

-- vs_add_job_card_spare: free text, no stock.
DROP FUNCTION "vs_add_job_card_spare"(uuid, uuid, uuid, integer, numeric);
CREATE FUNCTION "vs_add_job_card_spare" ("p_problem" uuid, "p_description" text, "p_part_no" text, "p_quantity" integer, "p_unit_price" numeric) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  spare_id UUID;
BEGIN
  IF NOT vehicle_service_can('record_job_charges') THEN
    RAISE EXCEPTION 'You are not allowed to record spares';
  END IF;
  IF p_description IS NULL OR btrim(p_description) = '' THEN
    RAISE EXCEPTION 'Describe the spare';
  END IF;
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be at least 1';
  END IF;
  IF p_unit_price IS NULL OR p_unit_price < 0 THEN
    RAISE EXCEPTION 'Enter a unit price of 0 or more';
  END IF;

  SELECT jc.* INTO card FROM vs_job_cards jc
    JOIN vs_job_card_problems p ON p.job_card_id = jc.id
    WHERE p.id = p_problem
    FOR UPDATE OF jc;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Problem not found'; END IF;
  IF card.status <> 'completed' THEN
    RAISE EXCEPTION 'Spares can be recorded only after the job card is completed (it is %)', card.status;
  END IF;

  INSERT INTO vs_job_card_spares (job_card_id, problem_id, description, part_no, quantity, unit_price, entered_by)
  VALUES (card.id, p_problem, btrim(p_description), NULLIF(btrim(p_part_no), ''), p_quantity, p_unit_price, auth.uid())
  RETURNING id INTO spare_id;

  RETURN spare_id;
END;
$$;
REVOKE ALL ON FUNCTION vs_add_job_card_spare(uuid, text, text, integer, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_add_job_card_spare(uuid, text, text, integer, numeric) TO authenticated, service_role;

-- vs_remove_job_card_spare: returns stock only for spares that were taken from inventory.
CREATE OR REPLACE FUNCTION "vs_remove_job_card_spare" ("p_spare" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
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

-- atlas:import vs_field_card_for_me.sql
-- atlas:import ../tables/vs_job_card_carry_items.sql

-- create "vs_add_carry_item" function
CREATE FUNCTION "vs_add_carry_item" ("p_job_card" uuid, "p_label" text, "p_quantity" integer) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE := vs_field_card_for_me(p_job_card);
  item_id uuid;
BEGIN
  IF card.picked_up_at IS NOT NULL THEN RAISE EXCEPTION 'The vehicle was picked up; the carry list is closed'; END IF;
  IF p_label IS NULL OR btrim(p_label) = '' THEN RAISE EXCEPTION 'Say what to carry'; END IF;
  IF p_quantity IS NULL OR p_quantity <= 0 THEN RAISE EXCEPTION 'Quantity must be at least 1'; END IF;
  INSERT INTO vs_job_card_carry_items (job_card_id, label, quantity) VALUES (card.id, btrim(p_label), p_quantity)
  RETURNING id INTO item_id;
  RETURN item_id;
END;
$$;
-- set comment to function: "vs_add_carry_item"
COMMENT ON FUNCTION "vs_add_carry_item" IS 'Adds a tool or spare to a field service carry list (advisor or field technician; KAN-127).';

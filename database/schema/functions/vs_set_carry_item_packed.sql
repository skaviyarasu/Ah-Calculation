-- atlas:import vs_field_card_for_me.sql
-- atlas:import ../tables/vs_job_card_carry_items.sql

-- create "vs_set_carry_item_packed" function
CREATE FUNCTION "vs_set_carry_item_packed" ("p_item" uuid, "p_packed" boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  item vs_job_card_carry_items%ROWTYPE;
  card vs_job_cards%ROWTYPE;
BEGIN
  SELECT * INTO item FROM vs_job_card_carry_items WHERE id = p_item;
  IF NOT FOUND THEN RAISE EXCEPTION 'Carry list item not found'; END IF;
  card := vs_field_card_for_me(item.job_card_id);
  IF card.picked_up_at IS NOT NULL THEN RAISE EXCEPTION 'The vehicle was picked up; the carry list is closed'; END IF;
  UPDATE vs_job_card_carry_items
     SET packed_at = CASE WHEN p_packed THEN COALESCE(packed_at, timezone('utc', now())) END,
         packed_by = CASE WHEN p_packed THEN COALESCE(packed_by, auth.uid()) END
   WHERE id = item.id;
END;
$$;
-- set comment to function: "vs_set_carry_item_packed"
COMMENT ON FUNCTION "vs_set_carry_item_packed" IS 'Ticks (or unticks) a carry list item as packed (advisor or field technician; KAN-127).';

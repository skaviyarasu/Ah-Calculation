-- atlas:import vs_field_card_for_me.sql
-- atlas:import ../tables/vs_job_card_carry_items.sql

-- create "vs_remove_carry_item" function
CREATE FUNCTION "vs_remove_carry_item" ("p_item" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  item vs_job_card_carry_items%ROWTYPE;
  card vs_job_cards%ROWTYPE;
BEGIN
  SELECT * INTO item FROM vs_job_card_carry_items WHERE id = p_item;
  IF NOT FOUND THEN RAISE EXCEPTION 'Carry list item not found'; END IF;
  card := vs_field_card_for_me(item.job_card_id);
  IF card.picked_up_at IS NOT NULL THEN RAISE EXCEPTION 'The vehicle was picked up; the carry list is closed'; END IF;
  DELETE FROM vs_job_card_carry_items WHERE id = item.id;
END;
$$;
-- set comment to function: "vs_remove_carry_item"
COMMENT ON FUNCTION "vs_remove_carry_item" IS 'Removes an item from a field service carry list (advisor or field technician; KAN-127).';

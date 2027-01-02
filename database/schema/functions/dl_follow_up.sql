-- atlas:import dl_can.sql
-- atlas:import dl_dealer.sql
-- atlas:import dl_next_follow_up.sql
-- atlas:import ../tables/dl_follow_ups.sql
-- atlas:import ../tables/dl_sales.sql

-- create "dl_follow_up" function
CREATE FUNCTION "dl_follow_up" ("p_sale" uuid, "p_how" text, "p_result" text, "p_note" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_sale dl_sales%ROWTYPE;
  v_today date := (timezone('Asia/Kolkata', now()))::date;
  v_note text := NULLIF(btrim(p_note), '');
BEGIN
  SELECT * INTO v_sale FROM dl_sales WHERE id = p_sale AND cancelled_at IS NULL AND (dl_can('manage') OR contact_id = dl_dealer()) FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF p_how IS NULL OR p_how NOT IN ('call', 'whatsapp', 'visit') THEN
    RAISE EXCEPTION 'Choose call, WhatsApp or visit.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_result IS NULL OR p_result NOT IN ('ok', 'problem', 'no_answer', 'stop') THEN
    RAISE EXCEPTION 'Choose what the customer said.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_result = 'problem' AND v_note IS NULL THEN
    RAISE EXCEPTION 'Type what the problem is.' USING ERRCODE = 'check_violation';
  END IF;
  IF length(v_note) > 500 THEN
    RAISE EXCEPTION 'The note is too long.' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO dl_follow_ups (sale_id, due_on, how, result, note) VALUES (p_sale, v_sale.next_follow_up, p_how, p_result, v_note);
  IF p_result = 'stop' THEN
    UPDATE dl_sales SET next_follow_up = NULL WHERE id = p_sale;
  ELSIF p_result <> 'no_answer' AND v_sale.next_follow_up <= v_today + 14 THEN
    -- a late one also counts for the next when that is less than 30 days away
    UPDATE dl_sales SET next_follow_up = dl_next_follow_up(sold_on, GREATEST(next_follow_up, v_today + 30), warranty_until) WHERE id = p_sale;
  END IF;
END;
$$;
-- set comment to function: "dl_follow_up"
COMMENT ON FUNCTION "dl_follow_up" IS 'Dealers: the dealer (own customers) or sales admin contacted the customer. ok or problem: the next one is due 3 months on (from 14 days before the due day; an earlier contact is only noted); no_answer: stays due; stop: no more follow-ups.';

-- atlas:import mf_can.sql
-- atlas:import ../tables/mf_work_orders.sql

-- create "mf_update_work_order" function
CREATE FUNCTION "mf_update_work_order" ("p_work_order" uuid, "p_customer" text, "p_phone" text, "p_promised" date, "p_note" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin changes work orders.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_promised IS NULL THEN
    RAISE EXCEPTION 'Give the promised date.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE mf_work_orders
     SET customer_name = NULLIF(btrim(p_customer), ''),
         customer_phone = NULLIF(regexp_replace(COALESCE(p_phone, ''), '[\s-]', '', 'g'), ''),
         promised_on = p_promised,
         note = NULLIF(btrim(p_note), ''),
         updated_at = timezone('utc'::text, now())
   WHERE id = p_work_order AND status = 'open';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only an open work order can be changed.' USING ERRCODE = 'check_violation';
  END IF;
END;
$$;
-- set comment to function: "mf_update_work_order"
COMMENT ON FUNCTION "mf_update_work_order" IS 'KAN-231, KAN-255 production planner or admin (manage_work_orders): change customer, phone, promised date or note of an open work order; the original promised date stays for on-time.';

-- atlas:import ../tables/sm_units.sql
-- atlas:import ../tables/mf_requests.sql

-- create "sm_close_order" function
CREATE FUNCTION "sm_close_order" ("p_block" uuid, "p_reason" text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_left boolean;
BEGIN
  IF EXISTS (SELECT 1 FROM sm_units WHERE block_id = p_block AND status = 'in_stock')
     OR EXISTS (SELECT 1 FROM mf_requests r LEFT JOIN mf_work_orders w ON w.id = r.work_order_id
                 WHERE r.block_id = p_block AND (r.status = 'open' OR (r.status = 'released' AND w.status = 'open'
                   AND EXISTS (SELECT 1 FROM mf_packs p WHERE p.work_order_id = w.id AND p.status = 'in_line')))) THEN
    RETURN;
  END IF;
  v_left := EXISTS (SELECT 1 FROM sm_units WHERE block_id = p_block AND status = 'dispatched');
  UPDATE sm_blocks SET status = CASE WHEN v_left THEN 'dispatched' ELSE 'released' END, ended_at = now(), ended_by = auth.uid(), end_reason = left(p_reason, 500)
   WHERE id = p_block AND status = 'confirmed';
END;
$$;
-- set comment to function: "sm_close_order"
COMMENT ON FUNCTION "sm_close_order" IS 'Supermarket, internal: ends a confirmed order once nothing of it is in stock or still to be made: dispatched, or released when nothing ever left. Not callable by users.';

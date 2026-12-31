-- atlas:import sm_close_order.sql
-- atlas:import ../tables/sm_units.sql
-- atlas:import ../tables/mf_requests.sql

-- create "sm_follow_work_order" function
CREATE FUNCTION "sm_follow_work_order" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_block uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  UPDATE sm_units u SET reserved = false, freed_by = auth.uid(), freed_reason = 'Work order cancelled'
    FROM mf_packs p WHERE p.id = u.mf_pack_id AND p.work_order_id = NEW.id AND u.reserved AND u.status = 'in_stock';
  UPDATE mf_requests SET status = 'cancelled', cancel_reason = left('Work order cancelled: ' || NEW.cancel_reason, 500), ended_at = now(), ended_by = auth.uid()
   WHERE work_order_id = NEW.id AND status = 'released' RETURNING block_id INTO v_block;
  IF v_block IS NOT NULL THEN
    PERFORM sm_close_order(v_block, 'Work order cancelled: ' || NEW.cancel_reason);
  END IF;
  RETURN NULL;
END;
$$;
-- set comment to function: "sm_follow_work_order"
COMMENT ON FUNCTION "sm_follow_work_order" IS 'Supermarket: when a work order is cancelled its request ends with the reason. Good batteries stay in stock: free, or still held when made for a supermarket order.';

-- atlas:import ../tables/sm_units.sql
-- atlas:import ../tables/mf_requests.sql
-- atlas:import ../tables/mf_work_order_lines.sql

-- create "sm_follow_pack" function
CREATE FUNCTION "sm_follow_pack" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_finished boolean := NEW.status = 'done';
BEGIN
  IF NOT v_finished AND (NEW.status <> 'in_line' OR NOT EXISTS (SELECT 1 FROM mf_stages WHERE id = NEW.stage_id AND code = 'packing')) THEN
    RETURN NULL;
  END IF;
  -- sales may cancel the order at the same moment
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  INSERT INTO sm_units (number, pack_model_id, stage, mf_pack_id, reserved, block_id, packed_at)
  SELECT NEW.number, l.pack_model_id, CASE WHEN v_finished THEN 'finished' ELSE 'before_packing' END, NEW.id,
         w.kind = 'customer' AND r.block_id IS NULL, b.id, CASE WHEN v_finished THEN now() END
    FROM mf_work_order_lines l JOIN mf_work_orders w ON w.id = l.work_order_id
    LEFT JOIN mf_requests r ON r.work_order_id = w.id
    LEFT JOIN sm_blocks b ON b.id = r.block_id AND b.status = 'confirmed'
   WHERE l.id = NEW.line_id
  ON CONFLICT (mf_pack_id) DO UPDATE SET stage = EXCLUDED.stage, packed_at = EXCLUDED.packed_at;
  RETURN NULL;
END;
$$;
-- set comment to function: "sm_follow_pack"
COMMENT ON FUNCTION "sm_follow_pack" IS 'Supermarket refill: a pack that passed the ageing test enters before packing, and is finished when Packing is finished. Made for a supermarket order: held for that order (free when sales cancelled it). Other customer work orders: reserved.';

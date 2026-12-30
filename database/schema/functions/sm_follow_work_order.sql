-- atlas:import ../tables/sm_units.sql

-- create "sm_follow_work_order" function
CREATE FUNCTION "sm_follow_work_order" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  UPDATE sm_units u SET reserved = false, freed_by = auth.uid(), freed_reason = 'Work order cancelled'
    FROM mf_packs p WHERE p.id = u.mf_pack_id AND p.work_order_id = NEW.id AND u.reserved AND u.status = 'in_stock';
  RETURN NULL;
END;
$$;
-- set comment to function: "sm_follow_work_order"
COMMENT ON FUNCTION "sm_follow_work_order" IS 'Supermarket: when a customer work order is cancelled, its batteries that passed the ageing test stay in stock and become free.';

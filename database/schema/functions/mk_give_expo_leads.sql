-- atlas:import mk_can.sql
-- atlas:import mk_is_member.sql
-- atlas:import ../tables/mk_expo_leads.sql

-- create "mk_give_expo_leads" function
CREATE FUNCTION "mk_give_expo_leads" ("p_ids" uuid[], "p_to" uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_admin boolean := mk_can('admin_marketing');
  v_n integer;
BEGIN
  IF NOT mk_can('record_expo_leads') THEN
    RAISE EXCEPTION 'Only marketing members give expo leads.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_to IS NULL OR NOT mk_is_member(p_to) THEN
    RAISE EXCEPTION 'An expo lead can only go to a marketing member.' USING ERRCODE = 'check_violation';
  END IF;
  IF coalesce(array_length(p_ids, 1), 0) = 0 THEN
    RETURN 0;
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_ids) AS t(id) WHERE NOT EXISTS (SELECT 1 FROM mk_expo_leads l WHERE l.id = t.id AND (v_admin OR l.owner_id = auth.uid()))) THEN
    RAISE EXCEPTION 'You can give only your own leads.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF EXISTS (SELECT 1 FROM mk_expo_leads WHERE id = ANY (p_ids) AND handed_over_at IS NOT NULL) THEN
    RAISE EXCEPTION 'A lead handed to Sales stays where it is. Untick it and try again.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM set_config('mk.giving', 'on', true);
  UPDATE mk_expo_leads SET owner_id = p_to WHERE id = ANY (p_ids) AND owner_id IS DISTINCT FROM p_to;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  PERFORM set_config('mk.giving', 'off', true);
  RETURN v_n;
END;
$$;
-- set comment to function: "mk_give_expo_leads"
COMMENT ON FUNCTION "mk_give_expo_leads" IS 'KAN-257: give expo leads to another marketing member. The owner gives own leads, the marketing admin any lead; leads handed to Sales stay. Returns how many moved; assigned_by / assigned_at stamped by mk_expo_leads_stamp.';

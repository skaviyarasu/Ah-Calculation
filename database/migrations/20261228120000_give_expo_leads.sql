-- KAN-257: the owner of an expo lead gives it to another marketing member (before: marketing admin only).
-- mk_give_expo_leads moves own leads (the marketing admin: any lead) to a member; leads handed to Sales stay.
-- The trigger lets an owner change through only from that function (transaction setting mk.giving).

-- modify "mk_expo_leads_stamp" function
CREATE OR REPLACE FUNCTION "mk_expo_leads_stamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- KAN-228: a lead handed to Sales stays as it was (only the link is cleared when Sales removes its lead)
  IF OLD.handed_over_at IS NOT NULL AND (to_jsonb(NEW) - 'sales_lead_id' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'sales_lead_id' - 'updated_at') THEN
    RAISE EXCEPTION 'This lead was handed to Sales and cannot be changed.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    -- KAN-257: the owner may give own leads, but only through mk_give_expo_leads (which sets mk.giving)
    IF NOT (mk_can('admin_marketing') OR (coalesce(current_setting('mk.giving', true), '') = 'on' AND OLD.owner_id IS NOT DISTINCT FROM auth.uid())) THEN
      RAISE EXCEPTION 'An expo lead stays with its owner; the owner or the marketing admin gives it to another member.' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT mk_is_member(NEW.owner_id) THEN
      RAISE EXCEPTION 'An expo lead can only go to a marketing member.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.assigned_by := auth.uid();
    NEW.assigned_at := timezone('utc'::text, now());
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.status_changed_at := timezone('utc'::text, now());
  END IF;
  NEW.created_at := OLD.created_at;
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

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

-- Signed-in users only (Atlas does not track GRANT / REVOKE here).
REVOKE ALL ON FUNCTION mk_give_expo_leads(uuid[], uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mk_give_expo_leads(uuid[], uuid) TO authenticated, service_role;

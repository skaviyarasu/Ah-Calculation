-- atlas:import cell_grouping_is_admin.sql
-- atlas:import ../tables/cell_grouping_devices.sql

-- create "cell_grouping_decide_device" function
CREATE FUNCTION "cell_grouping_decide_device" ("p_id" uuid, "p_action" text, "p_name" text DEFAULT NULL::text, "p_asset_tag" text DEFAULT NULL::text, "p_mac_address" text DEFAULT NULL::text) RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  d cell_grouping_devices;
  me_email TEXT := (SELECT email FROM auth.users WHERE id = auth.uid());
BEGIN
  IF NOT cell_grouping_is_admin() THEN RAISE EXCEPTION 'Only administrators can approve or revoke devices.'; END IF;
  SELECT * INTO d FROM cell_grouping_devices WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Device not found.'; END IF;

  IF p_action = 'approve' AND d.status = 'pending' THEN
    UPDATE cell_grouping_devices SET
      status = 'active',
      name = COALESCE(NULLIF(left(trim(p_name), 120), ''), name),
      asset_tag = NULLIF(left(trim(COALESCE(p_asset_tag, '')), 60), ''),
      mac_address = NULLIF(upper(left(trim(COALESCE(p_mac_address, '')), 40)), ''),
      decided_by = auth.uid(), decided_by_email = me_email, decided_at = TIMEZONE('utc'::text, NOW())
    WHERE id = p_id;
  ELSIF p_action = 'reject' AND d.status = 'pending' THEN
    UPDATE cell_grouping_devices SET status = 'rejected', decided_by = auth.uid(), decided_by_email = me_email, decided_at = TIMEZONE('utc'::text, NOW())
    WHERE id = p_id;
  ELSIF p_action = 'revoke' AND d.status = 'active' THEN
    UPDATE cell_grouping_devices SET status = 'revoked', revoked_by = auth.uid(), revoked_by_email = me_email, revoked_at = TIMEZONE('utc'::text, NOW())
    WHERE id = p_id;
  ELSE
    RAISE EXCEPTION 'Cannot % a device that is %.', p_action, d.status;
  END IF;
  RETURN json_build_object('id', p_id, 'action', p_action);
END;
$$;

-- KAN-256: Admin Studio can disable a user (anyone) and delete only an account that was never used.
-- Deleting a used account is unsafe here: most foreign keys to auth.users block the delete (job cards, bills,
-- leads...), others blank the name in logs, and battery_optimization_jobs.user_id deletes the Job Optimizer jobs.
-- admin_user_usage lists what points to a user (empty = may be deleted); admin_disabled_users lists the users
-- disabled by the edge function admin-manage-user (it keeps disabled_at / disabled_roles in app metadata).

-- create "admin_user_usage" function
CREATE FUNCTION "admin_user_usage" ("p_user" uuid) RETURNS TABLE ("record" text, "n" bigint) LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  r record;
  v_n bigint;
BEGIN
  IF NOT is_current_user_admin() THEN
    RAISE EXCEPTION 'Only administrators can see what a user has recorded.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  FOR r IN
    SELECT c.conrelid::regclass AS tbl, c.conrelid::regclass::text AS tbl_name, a.attname AS col
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
     WHERE c.contype = 'f' AND c.confrelid = 'auth.users'::regclass AND c.connamespace = 'public'::regnamespace
       AND NOT (c.conrelid::regclass::text, a.attname::text) IN (('user_roles', 'user_id'), ('user_branch_map', 'user_id'))
     ORDER BY 2, 3
  LOOP
    EXECUTE format('SELECT count(*) FROM %s WHERE %I = $1', r.tbl, r.col) INTO v_n USING p_user;
    IF v_n > 0 THEN
      record := r.tbl_name || '.' || r.col;
      n := v_n;
      RETURN NEXT;
    END IF;
  END LOOP;
END;
$$;
-- set comment to function: "admin_user_usage"
COMMENT ON FUNCTION "admin_user_usage" IS 'KAN-256: for administrators, every record that points to the user (each foreign key to auth.users in public, except the user''s own roles and branches) with its count. Empty = the account was never used and may be deleted.';

-- create "admin_disabled_users" function
CREATE FUNCTION "admin_disabled_users" () RETURNS TABLE ("user_id" uuid, "disabled_at" timestamptz, "disabled_roles" text[]) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.id,
       (u.raw_app_meta_data->>'disabled_at')::timestamptz,
       ARRAY(SELECT jsonb_array_elements_text(COALESCE(u.raw_app_meta_data->'disabled_roles', '[]'::jsonb)))
  FROM auth.users u
 WHERE is_current_user_admin() AND u.raw_app_meta_data ? 'disabled_at'
 ORDER BY 2 DESC;
$$;
-- set comment to function: "admin_disabled_users"
COMMENT ON FUNCTION "admin_disabled_users" IS 'KAN-256: for administrators, the users disabled in Admin Studio (edge function admin-manage-user: sign-in blocked, roles removed and kept here for Enable).';

-- Signed-in users only (Atlas does not track GRANT / REVOKE here); both check for an administrator inside.
REVOKE ALL ON FUNCTION admin_user_usage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_user_usage(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION admin_disabled_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_disabled_users() TO authenticated, service_role;

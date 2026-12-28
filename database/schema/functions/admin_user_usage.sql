-- atlas:import is_current_user_admin.sql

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

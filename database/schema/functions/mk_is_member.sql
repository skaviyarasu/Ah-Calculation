-- create "mk_is_member" function
CREATE FUNCTION "mk_is_member" ("p_user" uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT EXISTS (
  SELECT 1 FROM user_roles ur
  WHERE ur.user_id = p_user
    AND (ur.role = 'admin' OR EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role = ur.role AND rp.resource = 'marketing' AND rp.permission IN ('record_expo_leads', 'admin_marketing')))
);
$$;

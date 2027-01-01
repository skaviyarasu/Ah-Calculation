-- atlas:import ../tables/bi_dispatches.sql
-- atlas:import ../tables/dl_entered.sql
-- atlas:import ../tables/sm_units.sql

-- create "dl_unit_dealer" function
CREATE FUNCTION "dl_unit_dealer" ("p_unit" uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT COALESCE(e.contact_id, d.contact_id) FROM sm_units u
  LEFT JOIN dl_entered e ON e.unit_id = u.id AND e.rejected_at IS NULL
  LEFT JOIN bi_dispatches d ON d.id = u.dispatch_id
 WHERE u.id = p_unit AND u.status = 'dispatched';
$$;
-- set comment to function: "dl_unit_dealer"
COMMENT ON FUNCTION "dl_unit_dealer" IS 'Dealers, internal: the dealer who has this battery (dispatched to them, or entered by them), else null. Not callable by users.';

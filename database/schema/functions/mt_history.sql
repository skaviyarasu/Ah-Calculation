-- atlas:import mf_can.sql
-- atlas:import ../tables/mt_stock_movements.sql

-- create "mt_history" function
CREATE FUNCTION "mt_history" ("p_material" uuid) RETURNS TABLE ("id" uuid, "kind" text, "quantity" numeric, "note" text, "pack_number" text, "person" text, "created_at" timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT m.id, m.kind, m.quantity, m.note, p.number, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email), m.created_at
  FROM mt_stock_movements m LEFT JOIN mf_packs p ON p.id = m.pack_id LEFT JOIN auth.users u ON u.id = m.created_by
 WHERE m.material_id = p_material AND mf_can('view_production')
 ORDER BY m.created_at DESC LIMIT 50;
$$;
-- set comment to function: "mt_history"
COMMENT ON FUNCTION "mt_history" IS 'Materials, production: the last 50 changes of one material, who and why.';

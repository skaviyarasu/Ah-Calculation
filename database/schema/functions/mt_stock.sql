-- atlas:import mf_can.sql
-- atlas:import ../tables/mt_stock_movements.sql
-- atlas:import ../tables/mt_pack_materials.sql

-- create "mt_stock" function
CREATE FUNCTION "mt_stock" () RETURNS TABLE ("material_id" uuid, "on_hand" numeric, "reserved" numeric, "counted" boolean) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT m.id, COALESCE(v.n, 0), COALESCE(r.n, 0), v.n IS NOT NULL
  FROM mt_materials m
  LEFT JOIN (SELECT x.material_id, sum(x.quantity) AS n FROM mt_stock_movements x GROUP BY 1) v ON v.material_id = m.id
  LEFT JOIN (SELECT x.material_id, sum(x.quantity) AS n FROM mt_pack_materials x JOIN mf_packs p ON p.id = x.pack_id
              WHERE x.used_at IS NULL AND p.status = 'in_line' GROUP BY 1) r ON r.material_id = m.id
 WHERE mf_can('view_production');
$$;
-- set comment to function: "mt_stock"
COMMENT ON FUNCTION "mt_stock" IS 'Materials, production: on the shelf (may be below zero when more was used than counted) and reserved for released packs whose assembly has not started. Free = on_hand - reserved. counted = there is a count or receipt.';

-- atlas:import mt_stock.sql
-- atlas:import ../tables/mt_bill_of_material_lines.sql

-- create "mt_short_text" function
CREATE FUNCTION "mt_short_text" ("p_lines" jsonb) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT string_agg(m.name || ' ' || trim_scale(n.need - GREATEST(s.free, 0)) || ' ' || m.unit, ', ' ORDER BY m.name)
  FROM (SELECT r.material_id, sum(r.quantity * (l->>'quantity')::integer) AS need
          FROM jsonb_array_elements(p_lines) l JOIN mt_bill_of_material_lines r ON r.pack_model_id = (l->>'pack_model_id')::uuid GROUP BY 1) n
  JOIN mt_materials m ON m.id = n.material_id
  CROSS JOIN LATERAL (SELECT COALESCE((SELECT sum(x.quantity) FROM mt_stock_movements x WHERE x.material_id = m.id), 0)
          - COALESCE((SELECT sum(x.quantity) FROM mt_pack_materials x JOIN mf_packs p ON p.id = x.pack_id WHERE x.material_id = m.id AND x.used_at IS NULL AND p.status = 'in_line'), 0) AS free) s
 WHERE n.need > s.free;
$$;
-- set comment to function: "mt_short_text"
COMMENT ON FUNCTION "mt_short_text" IS 'Materials, internal: what is short for lines [{pack_model_id, quantity}], as text, or null when everything is there. Batteries without a recipe are not checked. Not callable by users.';

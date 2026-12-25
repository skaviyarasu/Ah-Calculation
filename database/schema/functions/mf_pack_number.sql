-- atlas:import ../tables/mf_packs.sql

-- create "mf_pack_number" function
CREATE FUNCTION "mf_pack_number" ("p_work_order" uuid) RETURNS text LANGUAGE sql STABLE SET "search_path" = public AS $$ SELECT w.number || '-' || CASE WHEN n < 10 THEN '0' || n::text ELSE n::text END FROM mf_work_orders w, LATERAL (SELECT count(*) + 1 AS n FROM mf_packs p WHERE p.work_order_id = w.id) c WHERE w.id = p_work_order; $$;
-- set comment to function: "mf_pack_number"
COMMENT ON FUNCTION "mf_pack_number" IS 'KAN-231: number for the next pack of a work order, WO-YYYY-NNNN-01, -02 ... (the caller holds the work order row lock).';

-- atlas:import sm_can.sql
-- atlas:import ../tables/sm_units.sql

-- create "sm_stock" function
CREATE FUNCTION "sm_stock" () RETURNS TABLE ("pack_model_id" uuid, "stage" text, "free" bigint, "blocked" bigint, "reserved" bigint) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.pack_model_id, u.stage,
       count(*) FILTER (WHERE NOT u.reserved AND (b.id IS NULL OR (b.status = 'blocked' AND b.expires_at <= now()))),
       count(*) FILTER (WHERE b.status = 'blocked' AND b.expires_at > now()),
       count(*) FILTER (WHERE u.reserved OR b.status = 'confirmed')
  FROM sm_units u LEFT JOIN sm_blocks b ON b.id = u.block_id
 WHERE u.status = 'in_stock' AND sm_can('view')
 GROUP BY u.pack_model_id, u.stage;
$$;
-- set comment to function: "sm_stock"
COMMENT ON FUNCTION "sm_stock" IS 'Supermarket: batteries in stock per model and stage: free, blocked (1 hour) and reserved (confirmed order, or made for a customer work order). A block past its hour counts as free.';

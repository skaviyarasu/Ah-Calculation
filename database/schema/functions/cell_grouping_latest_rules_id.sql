-- atlas:import ../tables/cell_grouping_rules.sql

-- create "cell_grouping_latest_rules_id" function
CREATE FUNCTION "cell_grouping_latest_rules_id" ("p_chemistry" text) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT id FROM cell_grouping_rules WHERE chemistry = p_chemistry ORDER BY uploaded_at DESC LIMIT 1; $$;

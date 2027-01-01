
-- create "dl_next_follow_up" function
CREATE FUNCTION "dl_next_follow_up" ("p_sold" date, "p_after" date, "p_until" date) RETURNS date LANGUAGE sql IMMUTABLE SET "search_path" = public AS $$
SELECT min(d) FROM (SELECT (p_sold + make_interval(months => 3 * n))::date AS d FROM generate_series(1, 100) n) x WHERE d > p_after AND d <= p_until;
$$;
-- set comment to function: "dl_next_follow_up"
COMMENT ON FUNCTION "dl_next_follow_up" IS 'Dealers: the first day after p_after that is 3, 6, 9… months after the sale and within the warranty; null = none left.';

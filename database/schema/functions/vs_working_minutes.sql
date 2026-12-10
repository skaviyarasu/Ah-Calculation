-- atlas:import ../tables/vs_shop_calendars.sql
-- atlas:import ../tables/vs_shop_holidays.sql
-- atlas:import ../tables/vs_shop_hours.sql

-- create "vs_working_minutes" function
CREATE FUNCTION "vs_working_minutes" ("p_branch" uuid, "p_from" timestamptz, "p_to" timestamptz) RETURNS numeric LANGUAGE sql STABLE SET "search_path" = public AS $$
WITH cal AS (
    SELECT c.id, c.time_zone FROM vs_shop_calendars c
     WHERE c.branch_id = p_branch OR c.branch_id IS NULL
     ORDER BY c.branch_id NULLS LAST LIMIT 1
  ),
  days AS (
    SELECT cal.id AS calendar_id, cal.time_zone, d::date AS day
      FROM cal, generate_series((p_from AT TIME ZONE cal.time_zone)::date, (p_to AT TIME ZONE cal.time_zone)::date, interval '1 day') AS d
     WHERE p_to > p_from
  ),
  windows AS (
    SELECT (days.day + h.opens) AT TIME ZONE days.time_zone AS w_start,
           (days.day + h.closes) AT TIME ZONE days.time_zone AS w_end,
           (days.day + h.break_start) AT TIME ZONE days.time_zone AS b_start,
           (days.day + h.break_end) AT TIME ZONE days.time_zone AS b_end
      FROM days
      JOIN vs_shop_hours h ON h.calendar_id = days.calendar_id AND h.weekday = EXTRACT(isodow FROM days.day)
     WHERE NOT EXISTS (SELECT 1 FROM vs_shop_holidays x WHERE x.calendar_id = days.calendar_id AND x.holiday = days.day)
  )
  SELECT COALESCE(round(sum(
           GREATEST(0, EXTRACT(epoch FROM (LEAST(p_to, w_end) - GREATEST(p_from, w_start))) / 60)
           - CASE WHEN b_start IS NULL THEN 0 ELSE GREATEST(0, EXTRACT(epoch FROM (LEAST(p_to, b_end) - GREATEST(p_from, b_start))) / 60) END
         ), 1), 0)
    FROM windows;
$$;
-- set comment to function: "vs_working_minutes"
COMMENT ON FUNCTION "vs_working_minutes" IS 'Shop working minutes between two times for a branch (its calendar, else the default).';

-- atlas:import vs_shop_calendars.sql

-- create "vs_shop_hours" table
CREATE TABLE "vs_shop_hours" (
  "calendar_id" uuid NOT NULL,
  "weekday" smallint NOT NULL,
  "opens" time NOT NULL,
  "closes" time NOT NULL,
  "break_start" time NULL,
  "break_end" time NULL,
  PRIMARY KEY ("calendar_id", "weekday"),
  CONSTRAINT "vs_shop_hours_calendar_id_fkey" FOREIGN KEY ("calendar_id") REFERENCES "vs_shop_calendars" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_shop_hours_break_check" CHECK (((break_start IS NULL) AND (break_end IS NULL)) OR ((break_start >= opens) AND (break_end > break_start) AND (break_end <= closes))),
  CONSTRAINT "vs_shop_hours_times_check" CHECK (closes > opens),
  CONSTRAINT "vs_shop_hours_weekday_check" CHECK ((weekday >= 1) AND (weekday <= 7))
);
-- set comment to table: "vs_shop_hours"
COMMENT ON TABLE "vs_shop_hours" IS 'Opening hours per ISO weekday (1 = Monday .. 7 = Sunday). No row = closed that day.';
-- enable row-level security for "vs_shop_hours" table
ALTER TABLE "vs_shop_hours" ENABLE ROW LEVEL SECURITY;

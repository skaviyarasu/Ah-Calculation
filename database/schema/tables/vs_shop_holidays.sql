-- atlas:import vs_shop_calendars.sql

-- create "vs_shop_holidays" table
CREATE TABLE "vs_shop_holidays" (
  "calendar_id" uuid NOT NULL,
  "holiday" date NOT NULL,
  "name" text NOT NULL,
  PRIMARY KEY ("calendar_id", "holiday"),
  CONSTRAINT "vs_shop_holidays_calendar_id_fkey" FOREIGN KEY ("calendar_id") REFERENCES "vs_shop_calendars" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_shop_holidays_name_check" CHECK (btrim(name) <> ''::text)
);
-- set comment to table: "vs_shop_holidays"
COMMENT ON TABLE "vs_shop_holidays" IS 'Dates the shop is closed.';
-- enable row-level security for "vs_shop_holidays" table
ALTER TABLE "vs_shop_holidays" ENABLE ROW LEVEL SECURITY;

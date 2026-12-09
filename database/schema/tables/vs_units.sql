-- atlas:import vs_vehicles.sql

-- create "vs_units" table
CREATE TABLE "vs_units" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "tag_no" text NOT NULL,
  "kind" text NOT NULL DEFAULT 'other',
  "manufacturer_serial" text NULL,
  "description" text NULL,
  "vehicle_id" uuid NULL,
  "notes" text NULL,
  "label_printed_at" timestamptz NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_units_tag_no_key" UNIQUE ("tag_no"),
  CONSTRAINT "vs_units_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_units_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vs_vehicles" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_units_kind_check" CHECK (kind = ANY (ARRAY['battery_pack'::text, 'controller'::text, 'charger'::text, 'motor'::text, 'other'::text])),
  CONSTRAINT "vs_units_tag_no_check" CHECK (tag_no ~ '^[A-Z0-9][A-Z0-9-]{1,29}$'::text)
);
-- create index "vs_units_serial_idx" to table: "vs_units"
CREATE INDEX "vs_units_serial_idx" ON "vs_units" ("manufacturer_serial");
-- create index "vs_units_vehicle_idx" to table: "vs_units"
CREATE INDEX "vs_units_vehicle_idx" ON "vs_units" ("vehicle_id");
-- set comment to table: "vs_units"
COMMENT ON TABLE "vs_units" IS 'Serviced units (battery pack, controller, charger, ...) identified by our sticker tag (QR + number); manufacturer serial optional.';
-- enable row-level security for "vs_units" table
ALTER TABLE "vs_units" ENABLE ROW LEVEL SECURITY;

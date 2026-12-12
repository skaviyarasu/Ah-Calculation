-- atlas:import vs_service_types.sql

-- create "vs_component_spares" table
CREATE TABLE "vs_component_spares" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "service_type_id" uuid NOT NULL,
  "unit_kind" text NULL,
  "description" text NOT NULL,
  "part_no" text NULL,
  "unit_price" numeric(14,2) NOT NULL DEFAULT 0,
  "gst_pct" numeric(5,2) NOT NULL DEFAULT 18,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_component_spares_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_component_spares_description_check" CHECK (btrim(description) <> ''::text),
  CONSTRAINT "vs_component_spares_gst_pct_check" CHECK ((gst_pct >= (0)::numeric) AND (gst_pct <= (100)::numeric)),
  CONSTRAINT "vs_component_spares_unit_kind_check" CHECK ((unit_kind IS NULL) OR (unit_kind = ANY (ARRAY['battery_pack'::text, 'controller'::text, 'charger'::text, 'motor'::text, 'other'::text]))),
  CONSTRAINT "vs_component_spares_unit_price_check" CHECK (unit_price >= (0)::numeric)
);
-- create index "vs_component_spares_type_idx" to table: "vs_component_spares"
CREATE INDEX "vs_component_spares_type_idx" ON "vs_component_spares" ("service_type_id", "unit_kind");
-- set comment to table: "vs_component_spares"
COMMENT ON TABLE "vs_component_spares" IS 'Spares price list per service type and component (unit kind; null = all); technicians pick from it during the repair (KAN-123).';
-- enable row-level security for "vs_component_spares" table
ALTER TABLE "vs_component_spares" ENABLE ROW LEVEL SECURITY;

-- create "sp_packs" table
CREATE TABLE "sp_packs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "chemistry" text NOT NULL,
  "voltage_v" numeric(6,1) NOT NULL,
  "capacity_ah" numeric(7,1) NOT NULL,
  "gst_pct" numeric(5,2) NOT NULL DEFAULT 18,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_packs_chemistry_voltage_v_capacity_ah_key" UNIQUE ("chemistry", "voltage_v", "capacity_ah"),
  CONSTRAINT "sp_packs_chemistry_check" CHECK (chemistry = ANY (ARRAY['LFP'::text, 'NMC'::text])),
  CONSTRAINT "sp_packs_voltage_v_check" CHECK (voltage_v > (0)::numeric),
  CONSTRAINT "sp_packs_capacity_ah_check" CHECK (capacity_ah > (0)::numeric),
  CONSTRAINT "sp_packs_gst_pct_check" CHECK ((gst_pct >= (0)::numeric) AND (gst_pct <= (100)::numeric))
);
COMMENT ON TABLE "sp_packs" IS 'Battery packs the sales team prices: chemistry, nominal voltage, capacity and GST % (KAN-139).';
-- enable row-level security for "sp_packs" table
ALTER TABLE "sp_packs" ENABLE ROW LEVEL SECURITY;

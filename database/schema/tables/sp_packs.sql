-- create "sp_packs" table
CREATE TABLE "sp_packs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "chemistry" text NOT NULL,
  "voltage_v" numeric(6,1) NOT NULL,
  "capacity_ah" numeric(7,1) NOT NULL,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "warranty_months" integer NULL,
  "replacement_months" integer NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_packs_chemistry_voltage_v_capacity_ah_key" UNIQUE ("chemistry", "voltage_v", "capacity_ah"),
  CONSTRAINT "sp_packs_chemistry_check" CHECK (chemistry = ANY (ARRAY['LFP'::text, 'NMC'::text])),
  CONSTRAINT "sp_packs_voltage_v_check" CHECK (voltage_v > (0)::numeric),
  CONSTRAINT "sp_packs_capacity_ah_check" CHECK (capacity_ah > (0)::numeric),
  CONSTRAINT "sp_packs_warranty_months_check" CHECK ((warranty_months >= 1) AND (warranty_months <= 240)),
  CONSTRAINT "sp_packs_replacement_months_check" CHECK (((replacement_months IS NULL) = (warranty_months IS NULL)) AND (replacement_months >= 0) AND (replacement_months <= warranty_months))
);
COMMENT ON TABLE "sp_packs" IS 'Battery packs the sales team prices, listed per chemistry: nominal voltage and capacity (KAN-139).';
-- set comment to column: "warranty_months" on table: "sp_packs"
COMMENT ON COLUMN "sp_packs"."warranty_months" IS 'Warranty of this battery in months from the day a dealer sells it (null = not set, no sale can be registered). Set with dl_set_warranty.';
-- set comment to column: "replacement_months" on table: "sp_packs"
COMMENT ON COLUMN "sp_packs"."replacement_months" IS 'The first part of the warranty, in months: the battery is replaced; after it, until warranty_months, it is serviced. Set together with warranty_months.';
-- enable row-level security for "sp_packs" table
ALTER TABLE "sp_packs" ENABLE ROW LEVEL SECURITY;

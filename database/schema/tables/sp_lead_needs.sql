-- atlas:import sp_leads.sql
-- atlas:import sp_packs.sql

-- create "sp_lead_needs" table
CREATE TABLE "sp_lead_needs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "lead_id" uuid NOT NULL,
  "voltage_v" numeric(6,1) NOT NULL,
  "capacity_ah" numeric(7,1) NOT NULL,
  "quantity" integer NOT NULL,
  "chemistry" text NULL,
  "use_for" text NULL,
  "pack_id" uuid NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_lead_needs_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "sp_leads" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_lead_needs_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_lead_needs_voltage_v_check" CHECK ((voltage_v > (0)::numeric) AND (voltage_v <= (2000)::numeric)),
  CONSTRAINT "sp_lead_needs_capacity_ah_check" CHECK ((capacity_ah > (0)::numeric) AND (capacity_ah <= (100000)::numeric)),
  CONSTRAINT "sp_lead_needs_quantity_check" CHECK ((quantity >= 1) AND (quantity <= 1000000)),
  CONSTRAINT "sp_lead_needs_chemistry_check" CHECK (chemistry = ANY (ARRAY['LFP'::text, 'NMC'::text])),
  CONSTRAINT "sp_lead_needs_use_for_check" CHECK (length(use_for) <= 80)
);
CREATE INDEX "sp_lead_needs_lead_id_idx" ON "sp_lead_needs" ("lead_id");
CREATE INDEX "sp_lead_needs_pack_id_idx" ON "sp_lead_needs" ("pack_id");
COMMENT ON TABLE "sp_lead_needs" IS 'What a lead asks for, as the customer says it: voltage, Ah, quantity (per month for a dealer), optional chemistry and use; pack_id = our pack matched to it. kWh = V x Ah / 1000 x quantity, from our pack once matched (KAN-144).';
-- enable row-level security for "sp_lead_needs" table
ALTER TABLE "sp_lead_needs" ENABLE ROW LEVEL SECURITY;

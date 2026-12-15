-- atlas:import sp_leads.sql
-- atlas:import sp_packs.sql

-- create "sp_lead_packs" table
CREATE TABLE "sp_lead_packs" (
  "lead_id" uuid NOT NULL,
  "pack_id" uuid NOT NULL,
  "added_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("lead_id", "pack_id"),
  CONSTRAINT "sp_lead_packs_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "sp_leads" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_lead_packs_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT
);
CREATE INDEX "sp_lead_packs_pack_id_idx" ON "sp_lead_packs" ("pack_id");
COMMENT ON TABLE "sp_lead_packs" IS 'The battery models (packs) a lead wants, for the lead''s price list (KAN-141).';
-- enable row-level security for "sp_lead_packs" table
ALTER TABLE "sp_lead_packs" ENABLE ROW LEVEL SECURITY;

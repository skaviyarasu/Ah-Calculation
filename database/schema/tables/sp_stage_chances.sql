-- create "sp_stage_chances" table
CREATE TABLE "sp_stage_chances" (
  "stage" text NOT NULL,
  "chance_pct" numeric(5,2) NOT NULL,
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("stage"),
  CONSTRAINT "sp_stage_chances_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_stage_chances_stage_check" CHECK (stage = ANY (ARRAY['lead'::text, 'prospect'::text, 'negotiation'::text, 'customer'::text, 'lost'::text])),
  CONSTRAINT "sp_stage_chances_chance_pct_check" CHECK ((chance_pct >= (0)::numeric) AND (chance_pct <= (100)::numeric))
);
COMMENT ON TABLE "sp_stage_chances" IS 'Chance of closing (%) for a lead at each stage, set by the admin; weights the kWh of open leads (KAN-144).';
-- enable row-level security for "sp_stage_chances" table
ALTER TABLE "sp_stage_chances" ENABLE ROW LEVEL SECURITY;

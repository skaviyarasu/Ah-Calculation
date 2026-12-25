-- atlas:import sp_warranties.sql

-- create "sp_rate_history" table
CREATE TABLE "sp_rate_history" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "chemistry" text NOT NULL,
  "old_rate" numeric(12,4) NULL,
  "new_rate" numeric(12,4) NULL,
  "old_gst_pct" numeric(5,2) NULL,
  "new_gst_pct" numeric(5,2) NULL,
  "changed_by" uuid NULL,
  "changed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "warranty_id" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_rate_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_rate_history_warranty_id_fkey" FOREIGN KEY ("warranty_id") REFERENCES "sp_warranties" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
-- create index
CREATE INDEX "sp_rate_history_changed_at_idx" ON "sp_rate_history" ("changed_at");
COMMENT ON TABLE "sp_rate_history" IS 'Every change of a price per Wh (warranty_id = the warranty option, KAN-232) or of a chemistry''s GST % (warranty_id null, rates null), written by triggers (KAN-139, KAN-140). Rates entered per kWh before KAN-140 were divided by 1000.';
-- enable row-level security for "sp_rate_history" table
ALTER TABLE "sp_rate_history" ENABLE ROW LEVEL SECURITY;

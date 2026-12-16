-- create "sp_target_history" table
CREATE TABLE "sp_target_history" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "owner_id" uuid NOT NULL,
  "month" date NOT NULL,
  "old_kwh" numeric(12,3) NULL,
  "new_kwh" numeric(12,3) NULL,
  "old_revenue" numeric(14,2) NULL,
  "new_revenue" numeric(14,2) NULL,
  "old_lfp_kwh" numeric(12,3) NULL,
  "new_lfp_kwh" numeric(12,3) NULL,
  "old_nmc_kwh" numeric(12,3) NULL,
  "new_nmc_kwh" numeric(12,3) NULL,
  "changed_by" uuid NULL,
  "changed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_target_history_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_target_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
CREATE INDEX "sp_target_history_owner_id_month_idx" ON "sp_target_history" ("owner_id", "month");
COMMENT ON TABLE "sp_target_history" IS 'Every change of a monthly target (null = not set / removed), written by a trigger, add-only (KAN-145).';
-- enable row-level security for "sp_target_history" table
ALTER TABLE "sp_target_history" ENABLE ROW LEVEL SECURITY;

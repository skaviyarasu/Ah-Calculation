-- create "sp_targets" table
CREATE TABLE "sp_targets" (
  "owner_id" uuid NOT NULL,
  "month" date NOT NULL,
  "kwh_target" numeric(12,3) NOT NULL,
  "revenue_target" numeric(14,2) NOT NULL,
  "lfp_kwh" numeric(12,3) NULL,
  "nmc_kwh" numeric(12,3) NULL,
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("owner_id", "month"),
  CONSTRAINT "sp_targets_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_targets_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_targets_month_check" CHECK (month = (date_trunc('month'::text, (month)::timestamp without time zone))::date),
  CONSTRAINT "sp_targets_kwh_target_check" CHECK (kwh_target >= (0)::numeric),
  CONSTRAINT "sp_targets_revenue_target_check" CHECK (revenue_target >= (0)::numeric),
  CONSTRAINT "sp_targets_split_check" CHECK (((lfp_kwh IS NULL) = (nmc_kwh IS NULL)) AND ((lfp_kwh IS NULL) OR ((lfp_kwh >= (0)::numeric) AND (nmc_kwh >= (0)::numeric) AND ((lfp_kwh + nmc_kwh) = kwh_target))))
);
COMMENT ON TABLE "sp_targets" IS 'A salesperson''s target for a month (first day): kWh and revenue before GST, optional LFP / NMC kWh split adding up to the kWh target. Set by the admin; the salesperson sees their own (KAN-145).';
-- enable row-level security for "sp_targets" table
ALTER TABLE "sp_targets" ENABLE ROW LEVEL SECURITY;

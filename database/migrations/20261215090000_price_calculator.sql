-- KAN-139: price calculator for the sales team.
-- One price per kWh (before GST) for LFP and one for NMC, the same for every dealer, set by the admin;
-- a fixed list of packs (voltage, Ah) for each chemistry. Pack price = V × Ah ÷ 1000 × rate.
-- Only the admin (manage_prices) changes rates and packs; the Sales role reads them, so the whole team
-- works from the same prices. Every rate change is kept in a history.

-- create "sp_can" function
CREATE FUNCTION "sp_can" ("p_permission" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT is_current_user_admin() OR current_user_has_any_permission(p_permission, 'sales'); $$;

-- create "sp_packs" table
CREATE TABLE "sp_packs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "chemistry" text NOT NULL,
  "voltage_v" numeric(6,1) NOT NULL,
  "capacity_ah" numeric(7,1) NOT NULL,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_packs_chemistry_voltage_v_capacity_ah_key" UNIQUE ("chemistry", "voltage_v", "capacity_ah"),
  CONSTRAINT "sp_packs_chemistry_check" CHECK (chemistry = ANY (ARRAY['LFP'::text, 'NMC'::text])),
  CONSTRAINT "sp_packs_voltage_v_check" CHECK (voltage_v > (0)::numeric),
  CONSTRAINT "sp_packs_capacity_ah_check" CHECK (capacity_ah > (0)::numeric)
);
COMMENT ON TABLE "sp_packs" IS 'Battery packs the sales team prices, listed per chemistry: nominal voltage and capacity (KAN-139).';
ALTER TABLE "sp_packs" ENABLE ROW LEVEL SECURITY;

-- create "sp_rates" table
CREATE TABLE "sp_rates" (
  "chemistry" text NOT NULL,
  "rate_per_kwh" numeric(12,2) NOT NULL,
  "gst_pct" numeric(5,2) NOT NULL DEFAULT 18,
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("chemistry"),
  CONSTRAINT "sp_rates_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_rates_chemistry_check" CHECK (chemistry = ANY (ARRAY['LFP'::text, 'NMC'::text])),
  CONSTRAINT "sp_rates_rate_per_kwh_check" CHECK (rate_per_kwh >= (0)::numeric),
  CONSTRAINT "sp_rates_gst_pct_check" CHECK ((gst_pct >= (0)::numeric) AND (gst_pct <= (100)::numeric))
);
COMMENT ON TABLE "sp_rates" IS 'Price per kWh before GST, and GST %, for each chemistry; the same for every dealer, set by the admin (KAN-139).';
ALTER TABLE "sp_rates" ENABLE ROW LEVEL SECURITY;

-- create "sp_rate_history" table
CREATE TABLE "sp_rate_history" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "chemistry" text NOT NULL,
  "old_rate" numeric(12,2) NULL,
  "new_rate" numeric(12,2) NULL,
  "old_gst_pct" numeric(5,2) NULL,
  "new_gst_pct" numeric(5,2) NULL,
  "changed_by" uuid NULL,
  "changed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_rate_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
CREATE INDEX "sp_rate_history_changed_at_idx" ON "sp_rate_history" ("changed_at");
COMMENT ON TABLE "sp_rate_history" IS 'Every change of a chemistry''s price per kWh or GST % (null = not set), written by a trigger (KAN-139).';
ALTER TABLE "sp_rate_history" ENABLE ROW LEVEL SECURITY;

-- create "sp_rates_stamp" function
CREATE FUNCTION "sp_rates_stamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := timezone('utc'::text, now());
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

-- create "sp_rates_log" function
CREATE FUNCTION "sp_rates_log" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO sp_rate_history (chemistry, old_rate, new_rate, old_gst_pct, new_gst_pct, changed_by)
    VALUES (NEW.chemistry, NULL, NEW.rate_per_kwh, NULL, NEW.gst_pct, auth.uid());
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.rate_per_kwh IS DISTINCT FROM OLD.rate_per_kwh OR NEW.gst_pct IS DISTINCT FROM OLD.gst_pct THEN
      INSERT INTO sp_rate_history (chemistry, old_rate, new_rate, old_gst_pct, new_gst_pct, changed_by)
      VALUES (NEW.chemistry, OLD.rate_per_kwh, NEW.rate_per_kwh, OLD.gst_pct, NEW.gst_pct, auth.uid());
    END IF;
  ELSE
    INSERT INTO sp_rate_history (chemistry, old_rate, new_rate, old_gst_pct, new_gst_pct, changed_by)
    VALUES (OLD.chemistry, OLD.rate_per_kwh, NULL, OLD.gst_pct, NULL, auth.uid());
  END IF;
  RETURN NULL;
END;
$$;

-- create triggers on "sp_rates"
CREATE TRIGGER "sp_rates_stamp" BEFORE INSERT OR UPDATE ON "sp_rates" FOR EACH ROW EXECUTE FUNCTION "sp_rates_stamp"();
CREATE TRIGGER "sp_rates_log" AFTER INSERT OR DELETE OR UPDATE ON "sp_rates" FOR EACH ROW EXECUTE FUNCTION "sp_rates_log"();

-- policies: the sales team reads, the admin (manage_prices) changes
CREATE POLICY "Price packs readable" ON "sp_packs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('use_price_calculator'::text) OR sp_can('manage_prices'::text));
CREATE POLICY "Price packs managed" ON "sp_packs" AS PERMISSIVE FOR ALL TO PUBLIC USING (sp_can('manage_prices'::text)) WITH CHECK (sp_can('manage_prices'::text));
CREATE POLICY "Price rates readable" ON "sp_rates" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('use_price_calculator'::text) OR sp_can('manage_prices'::text));
CREATE POLICY "Price rates managed" ON "sp_rates" AS PERMISSIVE FOR ALL TO PUBLIC USING (sp_can('manage_prices'::text)) WITH CHECK (sp_can('manage_prices'::text));
CREATE POLICY "Rate history readable" ON "sp_rate_history" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('manage_prices'::text));

-- Signed-in users only (Atlas does not track GRANT / REVOKE here).
REVOKE ALL ON FUNCTION sp_can(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sp_can(text) TO authenticated, service_role;

-- Role: Sales (assign it in Admin → users)
INSERT INTO role_catalog (role, label, description)
VALUES ('sales', 'Sales', 'Uses the price calculator: LFP and NMC pack prices from the price per kWh, with GST. Cannot change prices.')
ON CONFLICT (role) DO NOTHING;
INSERT INTO role_permissions (role, permission, resource, description) VALUES
  ('sales', 'use_price_calculator', 'sales', 'Use the price calculator (read packs and prices per kWh)'),
  ('admin', 'use_price_calculator', 'sales', 'Use the price calculator (read packs and prices per kWh)'),
  ('admin', 'manage_prices',        'sales', 'Change the price per kWh and the pack lists')
ON CONFLICT (role, permission, resource) DO NOTHING;

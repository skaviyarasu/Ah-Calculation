-- KAN-139: price calculator for the sales team.
-- Packs (LFP / NMC, voltage, Ah), dealers, a price per dealer and pack before GST, and a history of
-- every price change. Only the admin (manage_prices) changes prices; the Sales role reads them, so the
-- whole team works from the same prices. GST is per pack (default 18%).

-- create "sp_can" function
CREATE FUNCTION "sp_can" ("p_permission" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT is_current_user_admin() OR current_user_has_any_permission(p_permission, 'sales'); $$;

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
ALTER TABLE "sp_packs" ENABLE ROW LEVEL SECURITY;

-- create "sp_dealers" table
CREATE TABLE "sp_dealers" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "city" text NULL,
  "phone" text NULL,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_dealers_name_check" CHECK (btrim(name) <> ''::text)
);
CREATE UNIQUE INDEX "sp_dealers_name_idx" ON "sp_dealers" ((lower(btrim(name))));
COMMENT ON TABLE "sp_dealers" IS 'Dealers; each has its own price list (KAN-139).';
ALTER TABLE "sp_dealers" ENABLE ROW LEVEL SECURITY;

-- create "sp_dealer_prices" table
CREATE TABLE "sp_dealer_prices" (
  "dealer_id" uuid NOT NULL,
  "pack_id" uuid NOT NULL,
  "price" numeric(14,2) NOT NULL,
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("dealer_id", "pack_id"),
  CONSTRAINT "sp_dealer_prices_dealer_id_fkey" FOREIGN KEY ("dealer_id") REFERENCES "sp_dealers" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_dealer_prices_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_dealer_prices_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_dealer_prices_price_check" CHECK (price >= (0)::numeric)
);
CREATE INDEX "sp_dealer_prices_pack_idx" ON "sp_dealer_prices" ("pack_id");
COMMENT ON TABLE "sp_dealer_prices" IS 'Price of a pack for a dealer, before GST, set by the admin (KAN-139).';
ALTER TABLE "sp_dealer_prices" ENABLE ROW LEVEL SECURITY;

-- create "sp_price_history" table
CREATE TABLE "sp_price_history" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "dealer_id" uuid NOT NULL,
  "pack_id" uuid NOT NULL,
  "old_price" numeric(14,2) NULL,
  "new_price" numeric(14,2) NULL,
  "changed_by" uuid NULL,
  "changed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_price_history_dealer_id_fkey" FOREIGN KEY ("dealer_id") REFERENCES "sp_dealers" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_price_history_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_price_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
CREATE INDEX "sp_price_history_dealer_idx" ON "sp_price_history" ("dealer_id", "changed_at");
COMMENT ON TABLE "sp_price_history" IS 'Every dealer price change (old and new price; null = no price), written by a trigger (KAN-139).';
ALTER TABLE "sp_price_history" ENABLE ROW LEVEL SECURITY;

-- create "sp_dealer_prices_stamp" function
CREATE FUNCTION "sp_dealer_prices_stamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := timezone('utc'::text, now());
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

-- create "sp_dealer_prices_log" function
CREATE FUNCTION "sp_dealer_prices_log" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO sp_price_history (dealer_id, pack_id, old_price, new_price, changed_by)
    VALUES (NEW.dealer_id, NEW.pack_id, NULL, NEW.price, auth.uid());
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.price IS DISTINCT FROM OLD.price THEN
      INSERT INTO sp_price_history (dealer_id, pack_id, old_price, new_price, changed_by)
      VALUES (NEW.dealer_id, NEW.pack_id, OLD.price, NEW.price, auth.uid());
    END IF;
  ELSE
    INSERT INTO sp_price_history (dealer_id, pack_id, old_price, new_price, changed_by)
    VALUES (OLD.dealer_id, OLD.pack_id, OLD.price, NULL, auth.uid());
  END IF;
  RETURN NULL;
END;
$$;

-- create triggers on "sp_dealer_prices"
CREATE TRIGGER "sp_dealer_prices_stamp" BEFORE INSERT OR UPDATE ON "sp_dealer_prices" FOR EACH ROW EXECUTE FUNCTION "sp_dealer_prices_stamp"();
CREATE TRIGGER "sp_dealer_prices_log" AFTER INSERT OR DELETE OR UPDATE ON "sp_dealer_prices" FOR EACH ROW EXECUTE FUNCTION "sp_dealer_prices_log"();

-- policies: the sales team reads, the admin (manage_prices) changes
CREATE POLICY "Price packs readable" ON "sp_packs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('use_price_calculator'::text) OR sp_can('manage_prices'::text));
CREATE POLICY "Price packs managed" ON "sp_packs" AS PERMISSIVE FOR ALL TO PUBLIC USING (sp_can('manage_prices'::text)) WITH CHECK (sp_can('manage_prices'::text));
CREATE POLICY "Dealers readable" ON "sp_dealers" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('use_price_calculator'::text) OR sp_can('manage_prices'::text));
CREATE POLICY "Dealers managed" ON "sp_dealers" AS PERMISSIVE FOR ALL TO PUBLIC USING (sp_can('manage_prices'::text)) WITH CHECK (sp_can('manage_prices'::text));
CREATE POLICY "Dealer prices readable" ON "sp_dealer_prices" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('use_price_calculator'::text) OR sp_can('manage_prices'::text));
CREATE POLICY "Dealer prices managed" ON "sp_dealer_prices" AS PERMISSIVE FOR ALL TO PUBLIC USING (sp_can('manage_prices'::text)) WITH CHECK (sp_can('manage_prices'::text));
CREATE POLICY "Price history readable" ON "sp_price_history" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('manage_prices'::text));

-- Signed-in users only (Atlas does not track GRANT / REVOKE here).
REVOKE ALL ON FUNCTION sp_can(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sp_can(text) TO authenticated, service_role;

-- Role: Sales (assign it in Admin → users)
INSERT INTO role_catalog (role, label, description)
VALUES ('sales', 'Sales', 'Uses the price calculator: dealer prices for LFP and NMC packs with GST. Cannot change prices.')
ON CONFLICT (role) DO NOTHING;
INSERT INTO role_permissions (role, permission, resource, description) VALUES
  ('sales', 'use_price_calculator', 'sales', 'Use the price calculator (read dealer prices)'),
  ('admin', 'use_price_calculator', 'sales', 'Use the price calculator (read dealer prices)'),
  ('admin', 'manage_prices',        'sales', 'Change packs, dealers and dealer prices')
ON CONFLICT (role, permission, resource) DO NOTHING;

-- KAN-144: kWh is the business north star. A lead records what the customer asks for, as they say it
-- (need lines: voltage, Ah, quantity, optional chemistry and use, optionally matched to one of our packs);
-- the app converts it to kWh. A lead has a type (end customer or dealer; a dealer's quantity is per month),
-- a stage (lead, prospect, negotiation, customer, lost with a reason), an expected close month, and every
-- stage change is logged. The admin sets the chance of closing per stage (used to weight kWh).

-- modify "sp_leads" table
ALTER TABLE "sp_leads"
  ADD COLUMN "lead_type" text NOT NULL DEFAULT 'end_customer',
  ADD COLUMN "stage" text NOT NULL DEFAULT 'lead',
  ADD COLUMN "lost_reason" text NULL,
  ADD COLUMN "expected_close" date NULL,
  ADD COLUMN "stage_changed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  ADD CONSTRAINT "sp_leads_lead_type_check" CHECK (lead_type = ANY (ARRAY['end_customer'::text, 'dealer'::text])),
  ADD CONSTRAINT "sp_leads_stage_check" CHECK (stage = ANY (ARRAY['lead'::text, 'prospect'::text, 'negotiation'::text, 'customer'::text, 'lost'::text])),
  ADD CONSTRAINT "sp_leads_lost_reason_check" CHECK (((stage <> 'lost'::text) OR ((lost_reason IS NOT NULL) AND (length(btrim(lost_reason)) >= 1))) AND ((lost_reason IS NULL) OR (length(lost_reason) <= 300))),
  ADD CONSTRAINT "sp_leads_expected_close_check" CHECK (expected_close = (date_trunc('month'::text, (expected_close)::timestamp without time zone))::date);
CREATE INDEX "sp_leads_stage_idx" ON "sp_leads" ("stage");
COMMENT ON TABLE "sp_leads" IS 'A salesperson''s leads: name, optional company, phone (digits, optional +), location (required), optional map location (latitude/longitude, map link); type (end customer or dealer), stage (lead, prospect, negotiation, customer, lost with reason), expected close month (first day). Only the owner and the admin can see a lead; the admin may assign it to another salesperson (assigned_by/at) (KAN-141, KAN-142, KAN-144).';

-- modify "sp_leads_stamp" function: also stamps a stage change and clears the lost reason when not lost
CREATE OR REPLACE FUNCTION "sp_leads_stamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    IF NOT sp_is_salesperson(NEW.owner_id) THEN
      RAISE EXCEPTION 'A lead can only belong to a salesperson (Sales role or admin).' USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'UPDATE' THEN
      NEW.assigned_by := auth.uid();
      NEW.assigned_at := timezone('utc'::text, now());
    END IF;
  END IF;
  IF NEW.stage <> 'lost' THEN
    NEW.lost_reason := NULL;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := timezone('utc'::text, now());
    IF NEW.stage IS DISTINCT FROM OLD.stage THEN
      NEW.stage_changed_at := timezone('utc'::text, now());
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- create "sp_lead_stage_log" table
CREATE TABLE "sp_lead_stage_log" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "lead_id" uuid NOT NULL,
  "from_stage" text NULL,
  "to_stage" text NOT NULL,
  "lost_reason" text NULL,
  "changed_by" uuid NULL DEFAULT auth.uid(),
  "changed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_lead_stage_log_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "sp_leads" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_lead_stage_log_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
CREATE INDEX "sp_lead_stage_log_lead_id_changed_at_idx" ON "sp_lead_stage_log" ("lead_id", "changed_at");
COMMENT ON TABLE "sp_lead_stage_log" IS 'Every stage a lead entered (from_stage null = the lead was added), who and when; written by a trigger, add-only (KAN-144).';
ALTER TABLE "sp_lead_stage_log" ENABLE ROW LEVEL SECURITY;

-- create "sp_leads_log_stage" function: writes the stage log (definer: the log has no insert policy)
CREATE FUNCTION "sp_leads_log_stage" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.stage IS DISTINCT FROM OLD.stage THEN
    INSERT INTO sp_lead_stage_log (lead_id, from_stage, to_stage, lost_reason, changed_by)
    VALUES (NEW.id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.stage END, NEW.stage, NEW.lost_reason, auth.uid());
  END IF;
  RETURN NULL;
END;
$$;
-- create trigger "sp_leads_log_stage"
CREATE TRIGGER "sp_leads_log_stage" AFTER INSERT OR UPDATE ON "sp_leads" FOR EACH ROW EXECUTE FUNCTION "sp_leads_log_stage"();

-- Leads that already exist start their log at their current stage
INSERT INTO "sp_lead_stage_log" ("lead_id", "from_stage", "to_stage", "changed_by", "changed_at")
SELECT "id", NULL, "stage", NULL, "created_at" FROM "sp_leads";

-- create policy "Stage log of own leads readable"
CREATE POLICY "Stage log of own leads readable" ON "sp_lead_stage_log" AS PERMISSIVE FOR SELECT TO PUBLIC USING (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_lead_stage_log.lead_id));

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
ALTER TABLE "sp_lead_needs" ENABLE ROW LEVEL SECURITY;

-- create policy "Own lead needs"
CREATE POLICY "Own lead needs" ON "sp_lead_needs" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_lead_needs.lead_id)) WITH CHECK (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_lead_needs.lead_id));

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
ALTER TABLE "sp_stage_chances" ENABLE ROW LEVEL SECURITY;
INSERT INTO "sp_stage_chances" ("stage", "chance_pct", "updated_by") VALUES
  ('lead', 10, NULL), ('prospect', 40, NULL), ('negotiation', 70, NULL), ('customer', 100, NULL), ('lost', 0, NULL);
-- create trigger "sp_stage_chances_stamp" (who changed a chance, when; same stamp as the prices per Wh)
CREATE TRIGGER "sp_stage_chances_stamp" BEFORE UPDATE ON "sp_stage_chances" FOR EACH ROW EXECUTE FUNCTION "sp_rates_stamp"();

-- create policy "Stage chances readable"
CREATE POLICY "Stage chances readable" ON "sp_stage_chances" AS PERMISSIVE FOR SELECT TO PUBLIC USING (sp_can('use_price_calculator'::text) OR sp_can('manage_prices'::text));
-- create policy "Stage chances managed"
CREATE POLICY "Stage chances managed" ON "sp_stage_chances" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (sp_can('manage_prices'::text)) WITH CHECK (sp_can('manage_prices'::text));

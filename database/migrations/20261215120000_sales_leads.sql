-- KAN-141: sales leads. Each salesperson keeps their own leads (name, phone, location) and the battery
-- models each lead wants; the app makes a price list PDF from them. A salesperson sees, changes and
-- deletes only their own leads; the admin sees and manages everyone's (row-level security below).

-- create "sp_leads" table
CREATE TABLE "sp_leads" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "owner_id" uuid NOT NULL DEFAULT auth.uid(),
  "name" text NOT NULL,
  "phone" text NOT NULL,
  "location" text NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "assigned_by" uuid NULL,
  "assigned_at" timestamptz NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_leads_owner_id_phone_key" UNIQUE ("owner_id", "phone"),
  CONSTRAINT "sp_leads_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_leads_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_leads_name_check" CHECK ((length(btrim(name)) >= 1) AND (length(name) <= 120)),
  CONSTRAINT "sp_leads_phone_check" CHECK (phone ~ '^\+?[0-9]{7,15}$'::text),
  CONSTRAINT "sp_leads_location_check" CHECK (length(location) <= 200)
);
CREATE INDEX "sp_leads_owner_id_idx" ON "sp_leads" ("owner_id");
COMMENT ON TABLE "sp_leads" IS 'A salesperson''s leads: name, phone (digits, optional +), location. Only the owner and the admin can see a lead; the admin may assign it to another salesperson (assigned_by/at) (KAN-141).';
ALTER TABLE "sp_leads" ENABLE ROW LEVEL SECURITY;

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
ALTER TABLE "sp_lead_packs" ENABLE ROW LEVEL SECURITY;

-- create "sp_is_salesperson" function: the user may own leads (a role with use_price_calculator, or admin)
CREATE FUNCTION "sp_is_salesperson" ("p_user" uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT EXISTS (
  SELECT 1 FROM user_roles ur
  WHERE ur.user_id = p_user
    AND (ur.role = 'admin' OR EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role = ur.role AND rp.permission = 'use_price_calculator' AND rp.resource = 'sales'))
);
$$;
-- create "sp_salespeople" function: who the admin can assign leads to (empty for anyone but the admin)
CREATE FUNCTION "sp_salespeople" () RETURNS TABLE ("user_id" uuid, "name" text) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.id, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, u.id::text)
  FROM auth.users u
 WHERE is_current_user_admin() AND sp_is_salesperson(u.id)
 ORDER BY 2;
$$;

-- create "sp_leads_stamp" function: updated_at; on a new owner, the owner must be a salesperson and the
-- assignment is recorded (who, when)
CREATE FUNCTION "sp_leads_stamp" () RETURNS trigger LANGUAGE plpgsql AS $$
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
  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := timezone('utc'::text, now());
  END IF;
  RETURN NEW;
END;
$$;
-- create trigger "sp_leads_stamp"
CREATE TRIGGER "sp_leads_stamp" BEFORE INSERT OR UPDATE ON "sp_leads" FOR EACH ROW EXECUTE FUNCTION "sp_leads_stamp"();

-- create "sp_lead_owner_ok" function: the lead is the caller's own (with the price calculator), or the caller is the admin
CREATE FUNCTION "sp_lead_owner_ok" ("p_owner" uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
SELECT is_current_user_admin() OR (p_owner = auth.uid() AND sp_can('use_price_calculator'));
$$;

-- create policy "Own leads"
CREATE POLICY "Own leads" ON "sp_leads" AS PERMISSIVE FOR ALL TO PUBLIC USING (sp_lead_owner_ok(owner_id)) WITH CHECK (sp_lead_owner_ok(owner_id));
-- create policy "Own lead packs"
CREATE POLICY "Own lead packs" ON "sp_lead_packs" AS PERMISSIVE FOR ALL TO PUBLIC USING (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_lead_packs.lead_id)) WITH CHECK (EXISTS (SELECT 1 FROM sp_leads l WHERE l.id = sp_lead_packs.lead_id));

-- Role wording
UPDATE role_catalog SET description = 'Uses the price calculator (LFP and NMC pack prices from the price per Wh, with GST) and keeps own leads with price lists. Cannot change prices or see other salespeople''s leads.' WHERE role = 'sales';
UPDATE role_permissions SET description = 'Use the price calculator and keep own leads (read packs and prices per Wh)' WHERE permission = 'use_price_calculator' AND resource = 'sales';

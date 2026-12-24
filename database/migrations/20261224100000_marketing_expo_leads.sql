-- KAN-226: expo leads (Marketing). A marketing team member records each expo visitor: expo name, name, mobile,
-- customer segment, follow-up (date + how) and notes. A member sees, changes and removes only their own leads;
-- the marketing admin (admin_marketing) and the Administrator see and manage everyone's.
-- Built in Ah-Calc for the expo (owner, 24 Dec 2026), shaped like canonical sales/lead so it can move to Genie.
-- New resource "marketing": record_expo_leads, admin_marketing; new role "marketing".

-- Create "mk_can" function: Administrator, the permission on resource marketing, or the marketing admin (who may
-- also record leads)
CREATE FUNCTION "mk_can" ("p_permission" text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$ SELECT is_current_user_admin() OR current_user_has_any_permission(p_permission, 'marketing') OR (p_permission = 'record_expo_leads' AND current_user_has_any_permission('admin_marketing', 'marketing')); $$;
-- Set comment to function: "mk_can"
COMMENT ON FUNCTION "mk_can" IS 'KAN-226: Administrator, or a role with the permission on resource marketing; admin_marketing also counts as record_expo_leads.';
-- Create "mk_expo_leads" table
CREATE TABLE "mk_expo_leads" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "owner_id" uuid NOT NULL DEFAULT auth.uid(),
  "event_name" text NOT NULL,
  "name" text NOT NULL,
  "mobile" text NOT NULL,
  "segment" text NOT NULL,
  "follow_up_on" date NULL,
  "follow_up_how" text NULL,
  "notes" text NULL,
  "brand" text NOT NULL DEFAULT 'Genie',
  "selling_entity" text NOT NULL DEFAULT 'Duriyam',
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "mk_expo_leads_owner_id_mobile_key" UNIQUE ("owner_id", "mobile"),
  CONSTRAINT "mk_expo_leads_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mk_expo_leads_event_name_check" CHECK ((length(btrim(event_name)) >= 1) AND (length(event_name) <= 120)),
  CONSTRAINT "mk_expo_leads_name_check" CHECK ((length(btrim(name)) >= 1) AND (length(name) <= 120)),
  CONSTRAINT "mk_expo_leads_mobile_check" CHECK (mobile ~ '^\+?[0-9]{7,15}$'::text),
  CONSTRAINT "mk_expo_leads_segment_check" CHECK (segment = ANY (ARRAY['ev_owner'::text, 'ev_buyer'::text, 'architect'::text, 'contractor_engineer'::text, 'electrician'::text])),
  CONSTRAINT "mk_expo_leads_follow_up_how_check" CHECK (follow_up_how = ANY (ARRAY['call'::text, 'whatsapp'::text, 'visit'::text, 'send_quote'::text])),
  CONSTRAINT "mk_expo_leads_follow_up_check" CHECK ((follow_up_on IS NULL) = (follow_up_how IS NULL)),
  CONSTRAINT "mk_expo_leads_notes_check" CHECK (length(notes) <= 1000),
  CONSTRAINT "mk_expo_leads_brand_check" CHECK ((length(btrim(brand)) >= 1) AND (length(brand) <= 60)),
  CONSTRAINT "mk_expo_leads_selling_entity_check" CHECK ((length(btrim(selling_entity)) >= 1) AND (length(selling_entity) <= 60))
);
-- Create index "mk_expo_leads_owner_id_idx" to table: "mk_expo_leads"
CREATE INDEX "mk_expo_leads_owner_id_idx" ON "mk_expo_leads" ("owner_id");
-- Create index "mk_expo_leads_follow_up_on_idx" to table: "mk_expo_leads"
CREATE INDEX "mk_expo_leads_follow_up_on_idx" ON "mk_expo_leads" ("follow_up_on");
-- Set comment to table: "mk_expo_leads"
COMMENT ON TABLE "mk_expo_leads" IS 'Expo leads recorded by the marketing team: expo name, name, mobile (digits, optional +), customer segment (EV owner, EV buyer, architect, contractor/engineer, electrician), follow-up date + how (both or none), notes; brand and selling entity (Genie, Duriyam). A member sees own leads; the marketing admin sees all (KAN-226).';
-- Enable row-level security for "mk_expo_leads" table
ALTER TABLE "mk_expo_leads" ENABLE ROW LEVEL SECURITY;
-- Create "mk_expo_lead_ok" function: the caller may see and change a lead of this owner
CREATE FUNCTION "mk_expo_lead_ok" ("p_owner" uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT mk_can('admin_marketing') OR (p_owner = auth.uid() AND mk_can('record_expo_leads')); $$;
-- Create "mk_expo_leads_stamp" function: updated_at; the owner never changes (assigning comes with lead management)
CREATE FUNCTION "mk_expo_leads_stamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    RAISE EXCEPTION 'An expo lead stays with the member who recorded it.' USING ERRCODE = 'check_violation';
  END IF;
  NEW.created_at := OLD.created_at;
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;
-- Create trigger "mk_expo_leads_stamp"
CREATE TRIGGER "mk_expo_leads_stamp" BEFORE UPDATE ON "mk_expo_leads" FOR EACH ROW EXECUTE FUNCTION "mk_expo_leads_stamp"();
-- Create "mk_team_names" function: names of the members who recorded expo leads (marketing admin only)
CREATE FUNCTION "mk_team_names" () RETURNS TABLE ("user_id" uuid, "name" text) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
SELECT u.id, COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, u.id::text)
  FROM auth.users u
 WHERE mk_can('admin_marketing') AND EXISTS (SELECT 1 FROM mk_expo_leads l WHERE l.owner_id = u.id)
 ORDER BY 2;
$$;
-- Create policy "Own expo leads"
CREATE POLICY "Own expo leads" ON "mk_expo_leads" AS PERMISSIVE FOR ALL TO PUBLIC USING (mk_expo_lead_ok(owner_id)) WITH CHECK (mk_expo_lead_ok(owner_id));

-- Signed-in users only (Atlas does not track GRANT / REVOKE here).
REVOKE ALL ON FUNCTION mk_can(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mk_can(text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION mk_team_names() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mk_team_names() TO authenticated, service_role;

-- The Marketing role and the new permissions, so Admin Studio lists them.
INSERT INTO role_catalog (role, label, description)
VALUES ('marketing', 'Marketing', 'Records expo leads (name, mobile, customer segment, follow-up, notes) with voice typing and sees own leads.')
ON CONFLICT (role) DO NOTHING;
INSERT INTO role_permissions (role, permission, resource, description)
SELECT v.role, v.permission, v.resource, v.description
  FROM (VALUES
    ('marketing', 'record_expo_leads', 'marketing', 'Record expo leads and see own leads'),
    ('admin',     'record_expo_leads', 'marketing', 'Record expo leads and see own leads'),
    ('admin',     'admin_marketing',   'marketing', 'Marketing admin: see, change and download every member''s expo leads')
  ) AS v (role, permission, resource, description)
  JOIN role_catalog rc ON rc.role = v.role
ON CONFLICT (role, permission, resource) DO NOTHING;

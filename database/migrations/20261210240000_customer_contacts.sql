-- KAN-99: tell the customer when the plan slips (TPS customer focus). A log of contacts with the
-- customer about a job card: channel, whether they were reached, what was said. The app prompts
-- for a contact when the promise is revised, due within 4 hours, overdue, or an andon call is raised.
-- Written only through vs_log_customer_contact (service advisor / Accounts); kept, not edited.

-- create "vs_customer_contacts" table
CREATE TABLE "vs_customer_contacts" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "contacted_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "channel" text NOT NULL,
  "reached" boolean NOT NULL,
  "note" text NOT NULL,
  "contacted_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_customer_contacts_contacted_by_fkey" FOREIGN KEY ("contacted_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_customer_contacts_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_customer_contacts_channel_check" CHECK (channel = ANY (ARRAY['phone'::text, 'whatsapp'::text, 'sms'::text, 'email'::text, 'in_person'::text])),
  CONSTRAINT "vs_customer_contacts_note_check" CHECK (btrim(note) <> ''::text)
);
CREATE INDEX "vs_customer_contacts_card_idx" ON "vs_customer_contacts" ("job_card_id", "contacted_at");
COMMENT ON TABLE "vs_customer_contacts" IS 'Contacts with the customer about a job card (plan slips, delays). Written only by vs_log_customer_contact.';
ALTER TABLE "vs_customer_contacts" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Customer contacts readable" ON "vs_customer_contacts" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

CREATE FUNCTION "vs_log_customer_contact" ("p_job_card" uuid, "p_channel" text, "p_reached" boolean, "p_note" text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card_status TEXT;
  contact_id UUID;
BEGIN
  IF NOT (vehicle_service_can('manage_job_cards') OR vehicle_service_can('record_job_charges')) THEN
    RAISE EXCEPTION 'You are not allowed to log customer contacts';
  END IF;
  SELECT status INTO card_status FROM vs_job_cards WHERE id = p_job_card;
  IF card_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card_status = 'closed' THEN RAISE EXCEPTION 'The job card is closed'; END IF;
  IF p_reached IS NULL THEN RAISE EXCEPTION 'Say whether the customer was reached'; END IF;
  IF p_note IS NULL OR btrim(p_note) = '' THEN RAISE EXCEPTION 'Say what was told to the customer'; END IF;
  INSERT INTO vs_customer_contacts (job_card_id, channel, reached, note)
  VALUES (p_job_card, p_channel, p_reached, btrim(p_note))
  RETURNING id INTO contact_id;
  RETURN contact_id;
END;
$$;
REVOKE ALL ON FUNCTION vs_log_customer_contact(uuid, text, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_log_customer_contact(uuid, text, boolean, text) TO authenticated, service_role;

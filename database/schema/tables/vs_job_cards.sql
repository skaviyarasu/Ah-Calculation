-- atlas:import branches.sql
-- atlas:import contacts.sql
-- atlas:import vs_service_types.sql
-- atlas:import vs_technicians.sql
-- atlas:import vs_units.sql
-- atlas:import vs_vehicles.sql

-- create "vs_job_cards" table
CREATE TABLE "vs_job_cards" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_no" text NULL,
  "branch_id" uuid NULL,
  "customer_contact_id" uuid NULL,
  "customer_name" text NOT NULL,
  "customer_phone" text NULL,
  "odometer_km" numeric NULL,
  "received_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "expected_delivery_at" timestamptz NULL,
  "status" text NOT NULL DEFAULT 'open',
  "notes" text NULL,
  "completed_at" timestamptz NULL,
  "completed_by" uuid NULL,
  "closed_at" timestamptz NULL,
  "closed_by" uuid NULL,
  "created_by" uuid NOT NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "revised_delivery_at" timestamptz NULL,
  "delivered_at" timestamptz NULL,
  "delivered_by" uuid NULL,
  "phase" text NOT NULL DEFAULT 'inspection',
  "service_type_id" uuid NOT NULL,
  "vehicle_id" uuid NULL,
  "unit_id" uuid NULL,
  "firm_delivery_at" timestamptz NULL,
  "firm_set_at" timestamptz NULL,
  "firm_set_by" uuid NULL,
  "inspection_technician_id" uuid NULL,
  "inspection_planned_start_at" timestamptz NULL,
  "inspection_planned_end_at" timestamptz NULL,
  "inspection_done_at" timestamptz NULL,
  "closed_without_delivery_reason" text NULL,
  "spares_limit" numeric(12,2) NULL,
  "visit_kind" text NULL,
  "site_address" text NULL,
  "site_contact" text NULL,
  "picked_up_at" timestamptz NULL,
  "picked_up_by" uuid NULL,
  "pick_up_reason" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_cards_job_card_no_key" UNIQUE ("job_card_no"),
  CONSTRAINT "vs_job_cards_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_cards_closed_by_fkey" FOREIGN KEY ("closed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_cards_completed_by_fkey" FOREIGN KEY ("completed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_cards_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_cards_customer_contact_id_fkey" FOREIGN KEY ("customer_contact_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_cards_delivered_by_fkey" FOREIGN KEY ("delivered_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_cards_firm_set_by_fkey" FOREIGN KEY ("firm_set_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_cards_inspection_technician_id_fkey" FOREIGN KEY ("inspection_technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_cards_picked_up_by_fkey" FOREIGN KEY ("picked_up_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_cards_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_cards_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "vs_units" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_cards_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vs_vehicles" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_cards_inspection_plan_check" CHECK (((inspection_planned_start_at IS NULL) = (inspection_planned_end_at IS NULL)) AND ((inspection_planned_end_at IS NULL) OR (inspection_planned_end_at >= inspection_planned_start_at))),
  CONSTRAINT "vs_job_cards_phase_check" CHECK (phase = ANY (ARRAY['inspection'::text, 'quotation'::text, 'planning'::text, 'scheduled'::text, 'in_service'::text])),
  CONSTRAINT "vs_job_cards_pick_up_check" CHECK ((picked_up_at IS NULL) OR ((visit_kind = 'field'::text) AND (pick_up_reason IS NOT NULL) AND (btrim(pick_up_reason) <> ''::text))),
  CONSTRAINT "vs_job_cards_site_address_check" CHECK ((site_address IS NULL) OR (btrim(site_address) <> ''::text)),
  CONSTRAINT "vs_job_cards_spares_limit_check" CHECK ((spares_limit IS NULL) OR (spares_limit >= (0)::numeric)),
  CONSTRAINT "vs_job_cards_status_check" CHECK (status = ANY (ARRAY['open'::text, 'completed'::text, 'closed'::text])),
  CONSTRAINT "vs_job_cards_visit_kind_check" CHECK ((visit_kind IS NULL) OR (visit_kind = ANY (ARRAY['general'::text, 'problem'::text, 'field'::text])))
);
-- create index "vs_job_cards_delivery_idx" to table: "vs_job_cards"
CREATE INDEX "vs_job_cards_delivery_idx" ON "vs_job_cards" ("delivered_at", "expected_delivery_at");
-- create index "vs_job_cards_service_type_idx" to table: "vs_job_cards"
CREATE INDEX "vs_job_cards_service_type_idx" ON "vs_job_cards" ("service_type_id", "status");
-- create index "vs_job_cards_status_idx" to table: "vs_job_cards"
CREATE INDEX "vs_job_cards_status_idx" ON "vs_job_cards" ("status", "received_at" DESC);
-- create index "vs_job_cards_unit_idx" to table: "vs_job_cards"
CREATE INDEX "vs_job_cards_unit_idx" ON "vs_job_cards" ("unit_id");
-- create index "vs_job_cards_vehicle_idx" to table: "vs_job_cards"
CREATE INDEX "vs_job_cards_vehicle_idx" ON "vs_job_cards" ("vehicle_id");
-- set comment to table: "vs_job_cards"
COMMENT ON TABLE "vs_job_cards" IS 'Vehicle service job cards: open (advisor) -> completed (accounts add charges) -> closed (read-only). Never deleted.';
-- set comment to column: "expected_delivery_at" on table: "vs_job_cards"
COMMENT ON COLUMN "vs_job_cards"."expected_delivery_at" IS 'Provisional promise given at intake.';
-- set comment to column: "firm_delivery_at" on table: "vs_job_cards"
COMMENT ON COLUMN "vs_job_cards"."firm_delivery_at" IS 'Firm promise confirmed with the customer''s approval of the quotation; on-time is measured against it.';
-- set comment to column: "inspection_technician_id" on table: "vs_job_cards"
COMMENT ON COLUMN "vs_job_cards"."inspection_technician_id" IS 'Technician who does the inspection, on My work (KAN-110).';
-- set comment to column: "inspection_done_at" on table: "vs_job_cards"
COMMENT ON COLUMN "vs_job_cards"."inspection_done_at" IS 'When the inspection technician finished the inspection (vs_finish_my_inspection, KAN-110).';
-- set comment to column: "closed_without_delivery_reason" on table: "vs_job_cards"
COMMENT ON COLUMN "vs_job_cards"."closed_without_delivery_reason" IS 'Why an administrator closed the job card without a delivery (customer never collected, unit scrapped; KAN-113).';
-- set comment to column: "spares_limit" on table: "vs_job_cards"
COMMENT ON COLUMN "vs_job_cards"."spares_limit" IS 'Spares the customer agreed to, in rupees incl. GST; null = no limit (KAN-123).';
-- set comment to column: "visit_kind" on table: "vs_job_cards"
COMMENT ON COLUMN "vs_job_cards"."visit_kind" IS 'general = general service package, problem = problem attending only, field = field service; set when the service type uses visit kinds, changed only with vs_set_visit_kind (KAN-126).';
-- set comment to column: "site_address" on table: "vs_job_cards"
COMMENT ON COLUMN "vs_job_cards"."site_address" IS 'Field service: where the vehicle is; required when the card is a field service (KAN-127).';
-- set comment to column: "site_contact" on table: "vs_job_cards"
COMMENT ON COLUMN "vs_job_cards"."site_contact" IS 'Field service: who to call at the site (name and phone), shown to the field technician (KAN-127).';
-- set comment to column: "picked_up_at" on table: "vs_job_cards"
COMMENT ON COLUMN "vs_job_cards"."picked_up_at" IS 'Field service not solved on site: when the vehicle was picked up to the shop (vs_pick_up_vehicle); shop rules apply after it (KAN-127).';
-- set comment to column: "pick_up_reason" on table: "vs_job_cards"
COMMENT ON COLUMN "vs_job_cards"."pick_up_reason" IS 'Why the vehicle was picked up (what could not be done on site).';
-- enable row-level security for "vs_job_cards" table
ALTER TABLE "vs_job_cards" ENABLE ROW LEVEL SECURITY;

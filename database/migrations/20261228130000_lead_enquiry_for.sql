-- KAN-258: what a sales lead asks for. Leads came for batteries only; now also petrol to electric conversions
-- (XL, scooter, bike), new vehicles and vehicle service. One or more per lead; existing leads (and expo leads
-- handed over) default to battery. No prices or targets for the new kinds (the full CRM is built in Genie).
ALTER TABLE "sp_leads"
  ADD COLUMN "enquiry_for" text[] NOT NULL DEFAULT ARRAY['battery'::text],
  ADD COLUMN "enquiry_note" text NULL,
  ADD CONSTRAINT "sp_leads_enquiry_for_check" CHECK ((cardinality(enquiry_for) >= 1) AND (enquiry_for <@ ARRAY['battery'::text, 'conversion_xl'::text, 'conversion_scooter'::text, 'conversion_bike'::text, 'new_vehicle'::text, 'vehicle_service'::text])),
  ADD CONSTRAINT "sp_leads_enquiry_note_check" CHECK (length(enquiry_note) <= 500);
COMMENT ON TABLE "sp_leads" IS 'A salesperson''s leads: name, optional company, phone (digits, optional +), location (required), optional map location (latitude/longitude, map link); type (end customer or dealer), stage (lead, prospect, negotiation, customer, lost with reason), expected close month (first day); source (expo) and a note from Marketing when handed over; what the lead asks for (enquiry_for: battery, conversion_xl / _scooter / _bike = petrol to electric, new_vehicle, vehicle_service; one or more, default battery) with an optional note (KAN-258). Only the owner and the admin can see a lead; the admin may assign it to another salesperson (assigned_by/at) (KAN-141, KAN-142, KAN-144, KAN-228).';

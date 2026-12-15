-- KAN-142: a lead has an optional company name, a required location, and an optional map location
-- (latitude/longitude, both or neither, and/or a map link).

-- A lead saved without a location before this change gets "Not given" (location is now required).
UPDATE "sp_leads" SET "location" = 'Not given' WHERE "location" IS NULL OR btrim("location") = '';
ALTER TABLE "sp_leads" DROP CONSTRAINT "sp_leads_location_check";
ALTER TABLE "sp_leads" ALTER COLUMN "location" SET NOT NULL;
ALTER TABLE "sp_leads"
  ADD COLUMN "company" text NULL,
  ADD COLUMN "latitude" numeric(9,6) NULL,
  ADD COLUMN "longitude" numeric(9,6) NULL,
  ADD COLUMN "map_link" text NULL,
  ADD CONSTRAINT "sp_leads_location_check" CHECK ((length(btrim(location)) >= 1) AND (length(location) <= 200)),
  ADD CONSTRAINT "sp_leads_company_check" CHECK (length(company) <= 120),
  ADD CONSTRAINT "sp_leads_lat_lng_check" CHECK (((latitude IS NULL) = (longitude IS NULL)) AND ((latitude IS NULL) OR ((latitude >= ('-90'::integer)::numeric) AND (latitude <= (90)::numeric) AND (longitude >= ('-180'::integer)::numeric) AND (longitude <= (180)::numeric)))),
  ADD CONSTRAINT "sp_leads_map_link_check" CHECK ((map_link ~ '^https?://'::text) AND (length(map_link) <= 500));
COMMENT ON TABLE "sp_leads" IS 'A salesperson''s leads: name, optional company, phone (digits, optional +), location (required), optional map location (latitude/longitude, map link). Only the owner and the admin can see a lead; the admin may assign it to another salesperson (assigned_by/at) (KAN-141, KAN-142).';

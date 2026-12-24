-- atlas:import mk_can.sql

-- create "mk_expo_lead_ok" function
CREATE FUNCTION "mk_expo_lead_ok" ("p_owner" uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT mk_can('admin_marketing') OR (p_owner = auth.uid() AND mk_can('record_expo_leads')); $$;

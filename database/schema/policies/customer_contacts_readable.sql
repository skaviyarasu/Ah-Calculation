-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_customer_contacts.sql

-- create policy "Customer contacts readable"
CREATE POLICY "Customer contacts readable" ON "vs_customer_contacts" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

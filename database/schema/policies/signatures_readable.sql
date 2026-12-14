-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_signatures.sql

-- create policy "Signatures readable"
CREATE POLICY "Signatures readable" ON "vs_signatures" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

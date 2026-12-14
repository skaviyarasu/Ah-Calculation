-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_carry_items.sql

-- create policy "Carry items readable"
CREATE POLICY "Carry items readable" ON "vs_job_card_carry_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_technician_costs.sql

-- create policy "Technician costs readable by Accounts"
CREATE POLICY "Technician costs readable by Accounts" ON "vs_technician_costs" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_technician_cost'::text));

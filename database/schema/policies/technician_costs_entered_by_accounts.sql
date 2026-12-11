-- atlas:import ../functions/vehicle_service_can.sql
-- atlas:import ../tables/vs_technician_costs.sql

-- create policy "Technician costs entered by Accounts"
CREATE POLICY "Technician costs entered by Accounts" ON "vs_technician_costs" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (vehicle_service_can('view_technician_cost'::text) AND (set_by = auth.uid()));

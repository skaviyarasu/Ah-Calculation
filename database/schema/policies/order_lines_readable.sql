-- atlas:import ../tables/sp_orders.sql
-- atlas:import ../tables/sp_order_lines.sql

-- create policy "Order lines readable"
CREATE POLICY "Order lines readable" ON "sp_order_lines" AS PERMISSIVE FOR SELECT TO PUBLIC USING (EXISTS (SELECT 1 FROM sp_orders o WHERE o.id = sp_order_lines.order_id));

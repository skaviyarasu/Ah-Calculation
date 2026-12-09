-- atlas:import ../tables/inventory_locations.sql
-- atlas:import ../tables/inventory_stock_levels.sql

-- create "branch_stock_snapshot" view
CREATE VIEW "branch_stock_snapshot" (
  "item_id",
  "location_id",
  "branch_id",
  "quantity",
  "updated_at"
) AS SELECT isl.item_id,
    isl.location_id,
    il.branch_id,
    isl.quantity,
    isl.updated_at
   FROM inventory_stock_levels isl
     JOIN inventory_locations il ON il.id = isl.location_id;

-- atlas:import ensure_inventory_manager.sql
-- atlas:import ../tables/purchase_order_items.sql
-- atlas:import ../tables/purchase_orders.sql

-- create "create_purchase_order" function
CREATE FUNCTION "create_purchase_order" ("po_data" jsonb, "po_items" jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  new_po_id UUID;
BEGIN
  PERFORM ensure_inventory_manager();

  INSERT INTO purchase_orders (
    branch_id,
    supplier_id,
    location_id,
    order_number,
    status,
    expected_date,
    reference_number,
    notes,
    total_amount,
    created_by
  )
  SELECT
    (po_data->>'branch_id')::UUID,
    (po_data->>'supplier_id')::UUID,
    (po_data->>'location_id')::UUID,
    COALESCE(po_data->>'order_number', 'PO-' || TO_CHAR(NOW(), 'YYYYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 4)),
    COALESCE(po_data->>'status', 'draft'),
    (po_data->>'expected_date')::DATE,
    po_data->>'reference_number',
    po_data->>'notes',
    COALESCE((po_data->>'total_amount')::NUMERIC, 0),
    auth.uid()
  RETURNING id INTO new_po_id;

  INSERT INTO purchase_order_items (purchase_order_id, item_id, quantity, unit_price, notes)
  SELECT
    new_po_id,
    (item->>'item_id')::UUID,
    COALESCE((item->>'quantity')::NUMERIC, 0),
    (item->>'unit_price')::NUMERIC,
    item->>'notes'
  FROM jsonb_array_elements(po_items) AS item;

  UPDATE purchase_orders
    SET total_amount = COALESCE((
      SELECT SUM(COALESCE(quantity, 0) * COALESCE(unit_price, 0))
      FROM purchase_order_items
      WHERE purchase_order_id = new_po_id
    ), 0)
  WHERE id = new_po_id;

  RETURN new_po_id;
END;
$$;

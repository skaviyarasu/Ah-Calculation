-- atlas:import ensure_inventory_manager.sql
-- atlas:import ../tables/goods_receipt_items.sql
-- atlas:import ../tables/goods_receipts.sql
-- atlas:import ../tables/inventory_transactions.sql
-- atlas:import ../tables/purchase_order_items.sql
-- atlas:import ../tables/purchase_orders.sql

-- create "record_goods_receipt" function
CREATE FUNCTION "record_goods_receipt" ("gr_data" jsonb, "gr_items" jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  new_gr_id UUID;
  po_id UUID;
BEGIN
  PERFORM ensure_inventory_manager();

  po_id := (gr_data->>'purchase_order_id')::UUID;

  INSERT INTO goods_receipts (
    purchase_order_id,
    branch_id,
    location_id,
    receipt_number,
    reference_number,
    received_date,
    notes,
    created_by
  )
  SELECT
    po_id,
    (gr_data->>'branch_id')::UUID,
    (gr_data->>'location_id')::UUID,
    COALESCE(gr_data->>'receipt_number', 'GR-' || TO_CHAR(NOW(), 'YYYYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 4)),
    gr_data->>'reference_number',
    COALESCE((gr_data->>'received_date')::DATE, CURRENT_DATE),
    gr_data->>'notes',
    auth.uid()
  RETURNING id INTO new_gr_id;

  INSERT INTO goods_receipt_items (
    goods_receipt_id,
    purchase_order_item_id,
    item_id,
    quantity,
    unit_price,
    batch_code,
    expiry_date
  )
  SELECT
    new_gr_id,
    (item->>'purchase_order_item_id')::UUID,
    (item->>'item_id')::UUID,
    COALESCE((item->>'quantity')::NUMERIC, 0),
    (item->>'unit_price')::NUMERIC,
    item->>'batch_code',
    (item->>'expiry_date')::DATE
  FROM jsonb_array_elements(gr_items) AS item;

  -- Update purchase order line receipts
  UPDATE purchase_order_items poi
  SET received_quantity = COALESCE(received_quantity, 0) + src.quantity
  FROM (
    SELECT
      (item->>'purchase_order_item_id')::UUID AS poi_id,
      COALESCE((item->>'quantity')::NUMERIC, 0) AS quantity
    FROM jsonb_array_elements(gr_items) item
    WHERE item ? 'purchase_order_item_id'
  ) src
  WHERE poi.id = src.poi_id;

  -- Create inventory transactions for each item
  INSERT INTO inventory_transactions (
    item_id,
    transaction_type,
    quantity,
    unit_price,
    reference_number,
    reference_type,
    location_id,
    purchase_order_id,
    goods_receipt_id,
    branch_id,
    created_by
  )
  SELECT
    (item->>'item_id')::UUID,
    'in',
    COALESCE((item->>'quantity')::NUMERIC, 0),
    (item->>'unit_price')::NUMERIC,
    gr_data->>'reference_number',
    'goods_receipt',
    (gr_data->>'location_id')::UUID,
    po_id,
    new_gr_id,
    (gr_data->>'branch_id')::UUID,
    auth.uid()
  FROM jsonb_array_elements(gr_items) AS item;

  -- Update purchase order status
  IF po_id IS NOT NULL THEN
    UPDATE purchase_orders
    SET status = CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM purchase_order_items
        WHERE purchase_order_id = po_id
          AND COALESCE(received_quantity, 0) < COALESCE(quantity, 0)
      ) THEN 'received'
      ELSE 'partial'
    END,
    updated_at = timezone('utc', now())
    WHERE id = po_id;
  END IF;

  RETURN new_gr_id;
END;
$$;

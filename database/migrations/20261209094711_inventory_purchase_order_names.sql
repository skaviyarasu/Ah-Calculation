-- KAN-83: our purchase order tables become inv_purchase_orders / inv_purchase_order_items,
-- because hosted Supabase already has unrelated purchase_orders / purchase_order_items tables
-- (a separate job card system). Written by hand: Atlas would plan a rename as drop + create.
-- Guarded: renames only our own tables (they have po_number / po_id) and only once, so it
-- never touches the other system's tables. Hosted gets the inv_ tables from the KAN-83
-- install script instead and does not need this file.
-- A rename, not a drop: rows are kept, and the app reads the new names in the same change.
-- atlas:nolint DS102 BC103
DO $$
BEGIN
  IF to_regclass('public.inv_purchase_orders') IS NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'purchase_orders' AND column_name = 'po_number') THEN
    ALTER TABLE public.purchase_orders RENAME TO inv_purchase_orders;
    ALTER INDEX public.purchase_orders_pkey RENAME TO inv_purchase_orders_pkey;
    ALTER INDEX public.purchase_orders_po_number_key RENAME TO inv_purchase_orders_po_number_key;
    ALTER TABLE public.inv_purchase_orders RENAME CONSTRAINT purchase_orders_created_by_fkey TO inv_purchase_orders_created_by_fkey;
    ALTER TABLE public.inv_purchase_orders RENAME CONSTRAINT purchase_orders_vendor_id_fkey TO inv_purchase_orders_vendor_id_fkey;
    ALTER TABLE public.inv_purchase_orders RENAME CONSTRAINT purchase_orders_status_check TO inv_purchase_orders_status_check;
    ALTER TRIGGER purchase_orders_set_updated_at ON public.inv_purchase_orders RENAME TO inv_purchase_orders_set_updated_at;
    ALTER INDEX public.idx_purchase_orders_status RENAME TO idx_inv_purchase_orders_status;
    ALTER INDEX public.idx_purchase_orders_vendor RENAME TO idx_inv_purchase_orders_vendor;
  END IF;
  IF to_regclass('public.inv_purchase_order_items') IS NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'purchase_order_items' AND column_name = 'po_id') THEN
    ALTER TABLE public.purchase_order_items RENAME TO inv_purchase_order_items;
    ALTER INDEX public.purchase_order_items_pkey RENAME TO inv_purchase_order_items_pkey;
    ALTER INDEX public.purchase_order_items_po_idx RENAME TO inv_purchase_order_items_po_idx;
    ALTER TABLE public.inv_purchase_order_items RENAME CONSTRAINT purchase_order_items_item_id_fkey TO inv_purchase_order_items_item_id_fkey;
    ALTER TABLE public.inv_purchase_order_items RENAME CONSTRAINT purchase_order_items_po_id_fkey TO inv_purchase_order_items_po_id_fkey;
    ALTER TABLE public.inv_purchase_order_items RENAME CONSTRAINT purchase_order_items_purchase_order_id_fkey TO inv_purchase_order_items_purchase_order_id_fkey;
  END IF;
END
$$;

-- Functions that name the tables in their body.
CREATE OR REPLACE FUNCTION public.create_purchase_order(po_data jsonb, po_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  new_po_id UUID;
BEGIN
  PERFORM ensure_inventory_manager();

  INSERT INTO inv_purchase_orders (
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

  INSERT INTO inv_purchase_order_items (purchase_order_id, item_id, quantity, unit_price, notes)
  SELECT
    new_po_id,
    (item->>'item_id')::UUID,
    COALESCE((item->>'quantity')::NUMERIC, 0),
    (item->>'unit_price')::NUMERIC,
    item->>'notes'
  FROM jsonb_array_elements(po_items) AS item;

  UPDATE inv_purchase_orders
    SET total_amount = COALESCE((
      SELECT SUM(COALESCE(quantity, 0) * COALESCE(unit_price, 0))
      FROM inv_purchase_order_items
      WHERE purchase_order_id = new_po_id
    ), 0)
  WHERE id = new_po_id;

  RETURN new_po_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.generate_po_number()
 RETURNS text
 LANGUAGE plpgsql
AS $function$
DECLARE
  today DATE := CURRENT_DATE;
  date_prefix TEXT;
  sequence_num INTEGER;
BEGIN
  date_prefix := TO_CHAR(today, 'YYYYMMDD');
  
  SELECT COALESCE(MAX(CAST(SUBSTRING(po_number FROM LENGTH(date_prefix) + 2) AS INTEGER)), 0) + 1
  INTO sequence_num
  FROM inv_purchase_orders
  WHERE po_number LIKE date_prefix || '-%';
  
  RETURN 'PO-' || date_prefix || '-' || LPAD(sequence_num::TEXT, 4, '0');
END;
$function$
;

CREATE OR REPLACE FUNCTION public.record_goods_receipt(gr_data jsonb, gr_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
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
  UPDATE inv_purchase_order_items poi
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
    UPDATE inv_purchase_orders
    SET status = CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM inv_purchase_order_items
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
$function$;

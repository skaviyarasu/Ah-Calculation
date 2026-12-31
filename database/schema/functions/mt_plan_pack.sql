-- atlas:import ../tables/mt_pack_materials.sql
-- atlas:import ../tables/mt_bill_of_material_lines.sql

-- create "mt_plan_pack" function
CREATE FUNCTION "mt_plan_pack" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  INSERT INTO mt_pack_materials (pack_id, material_id, quantity)
  SELECT NEW.id, r.material_id, r.quantity FROM mf_work_order_lines l JOIN mt_bill_of_material_lines r ON r.pack_model_id = l.pack_model_id WHERE l.id = NEW.line_id;
  RETURN NULL;
END;
$$;
-- set comment to function: "mt_plan_pack"
COMMENT ON FUNCTION "mt_plan_pack" IS 'Materials: a pack released to the line (also the replacement of a failed one) reserves the materials of its recipe.';

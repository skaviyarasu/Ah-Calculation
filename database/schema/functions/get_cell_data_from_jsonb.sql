-- create "get_cell_data_from_jsonb" function
CREATE FUNCTION "get_cell_data_from_jsonb" ("job_cell_data" jsonb) RETURNS TABLE ("series_index" integer, "parallel_index" integer, "capacity_mah" numeric, "voltage" numeric) LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  grid_data JSONB;
  row_data JSONB;
  cell_data JSONB;
  s_idx INTEGER := 0;
  p_idx INTEGER;
BEGIN
  IF job_cell_data IS NULL OR job_cell_data->'grid' IS NULL THEN
    RETURN;
  END IF;

  grid_data := job_cell_data->'grid';
  
  FOR row_data IN SELECT * FROM jsonb_array_elements(grid_data)
  LOOP
    p_idx := 0;
    FOR cell_data IN SELECT * FROM jsonb_array_elements(row_data->'cells')
    LOOP
      RETURN QUERY SELECT
        s_idx,
        p_idx,
        (cell_data->>'ah')::NUMERIC,
        CASE 
          WHEN cell_data->>'v' IS NULL OR cell_data->>'v' = 'null' THEN NULL
          ELSE (cell_data->>'v')::NUMERIC
        END;
      p_idx := p_idx + 1;
    END LOOP;
    s_idx := s_idx + 1;
  END LOOP;
END;
$$;

-- KAN-263: a goal is set from battery models and the warranty sold; kWh and price-list revenue are worked out
-- from them. Older goals (no lines) keep their typed kWh.
ALTER TABLE "sp_goals"
  ADD COLUMN "lines" jsonb NULL,
  ADD COLUMN "warranty_id" uuid NULL,
  ADD COLUMN "warranty_name" text NULL,
  ADD CONSTRAINT "sp_goals_warranty_id_fkey" FOREIGN KEY ("warranty_id") REFERENCES "sp_warranties" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  ADD CONSTRAINT "sp_goals_lines_check" CHECK ((lines IS NULL) OR ((jsonb_typeof(lines) = 'array'::text) AND (jsonb_array_length(lines) >= 1) AND (jsonb_array_length(lines) <= 50))),
  ADD CONSTRAINT "sp_goals_warranty_name_check" CHECK (length(warranty_name) <= 60);
CREATE INDEX "sp_goals_warranty_id_idx" ON "sp_goals" ("warranty_id");
COMMENT ON TABLE "sp_goals" IS 'A goal on one of the salesperson''s leads for a month: kWh, revenue before GST, close-by date in the month (KAN-146). Changes only while the month''s plan is a draft or sent back. KAN-263: set from battery models (lines: pack, chemistry, V, Ah, quantity as chosen) and the warranty sold; kWh and price-list revenue worked out from them. Goals without lines had their kWh typed.';

-- atlas:import sm_blocks.sql
-- atlas:import sp_packs.sql

-- create "sm_block_lines" table
CREATE TABLE "sm_block_lines" (
  "block_id" uuid NOT NULL,
  "pack_model_id" uuid NOT NULL,
  "wanted" integer NOT NULL,
  "blocked" integer NOT NULL,
  PRIMARY KEY ("block_id", "pack_model_id"),
  CONSTRAINT "sm_block_lines_block_id_fkey" FOREIGN KEY ("block_id") REFERENCES "sm_blocks" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sm_block_lines_pack_model_id_fkey" FOREIGN KEY ("pack_model_id") REFERENCES "sp_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sm_block_lines_wanted_check" CHECK ((wanted >= 1) AND (wanted <= 500)),
  CONSTRAINT "sm_block_lines_blocked_check" CHECK ((blocked >= 0) AND (blocked <= wanted))
);
-- set comment to table: "sm_block_lines"
COMMENT ON TABLE "sm_block_lines" IS 'Batteries of a supermarket block: how many the order wants and how many were blocked; the difference is short and needs a work order.';
-- enable row-level security for "sm_block_lines" table
ALTER TABLE "sm_block_lines" ENABLE ROW LEVEL SECURITY;

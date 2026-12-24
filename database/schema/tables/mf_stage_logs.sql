-- atlas:import mf_packs.sql

-- create "mf_stage_logs" table
CREATE TABLE "mf_stage_logs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "pack_id" uuid NOT NULL,
  "stage_id" uuid NOT NULL,
  "started_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "started_by" uuid NULL DEFAULT auth.uid(),
  "ended_at" timestamptz NULL,
  "ended_by" uuid NULL,
  "note" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "mf_stage_logs_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "mf_packs" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_stage_logs_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "mf_stages" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "mf_stage_logs_started_by_fkey" FOREIGN KEY ("started_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mf_stage_logs_ended_by_fkey" FOREIGN KEY ("ended_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "mf_stage_logs_times_check" CHECK ((ended_at IS NULL) OR (ended_at >= started_at)),
  CONSTRAINT "mf_stage_logs_note_check" CHECK (length(note) <= 500)
);
-- create index "mf_stage_logs_one_running_idx" to table: "mf_stage_logs"
CREATE UNIQUE INDEX "mf_stage_logs_one_running_idx" ON "mf_stage_logs" ("pack_id") WHERE (ended_at IS NULL);
-- create index "mf_stage_logs_pack_id_idx" to table: "mf_stage_logs"
CREATE INDEX "mf_stage_logs_pack_id_idx" ON "mf_stage_logs" ("pack_id");
-- create index "mf_stage_logs_stage_id_started_at_idx" to table: "mf_stage_logs"
CREATE INDEX "mf_stage_logs_stage_id_started_at_idx" ON "mf_stage_logs" ("stage_id", "started_at");
-- set comment to table: "mf_stage_logs"
COMMENT ON TABLE "mf_stage_logs" IS 'Start and finish of each pack at each stage, who started and finished it; one running stage per pack. Working time = finish - start, waiting = previous finish to this start (KAN-231).';
-- enable row-level security for "mf_stage_logs" table
ALTER TABLE "mf_stage_logs" ENABLE ROW LEVEL SECURITY;

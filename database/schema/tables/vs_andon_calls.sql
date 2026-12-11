-- atlas:import vs_deviation_reasons.sql
-- atlas:import vs_job_card_problems.sql
-- atlas:import vs_job_cards.sql

-- create "vs_andon_calls" table
CREATE TABLE "vs_andon_calls" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "problem_id" uuid NULL,
  "reason_id" uuid NOT NULL,
  "note" text NULL,
  "raised_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "raised_by" uuid NULL DEFAULT auth.uid(),
  "acknowledged_at" timestamptz NULL,
  "acknowledged_by" uuid NULL,
  "resolved_at" timestamptz NULL,
  "resolved_by" uuid NULL,
  "resolution" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_andon_calls_acknowledged_by_fkey" FOREIGN KEY ("acknowledged_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_andon_calls_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_andon_calls_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_andon_calls_raised_by_fkey" FOREIGN KEY ("raised_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_andon_calls_reason_id_fkey" FOREIGN KEY ("reason_id") REFERENCES "vs_deviation_reasons" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_andon_calls_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_andon_calls_acknowledged_after_raised" CHECK ((acknowledged_at IS NULL) OR (acknowledged_at >= raised_at)),
  CONSTRAINT "vs_andon_calls_resolved_check" CHECK ((resolved_at IS NULL) OR ((resolved_at >= raised_at) AND (acknowledged_at IS NOT NULL) AND (resolution IS NOT NULL) AND (btrim(resolution) <> ''::text)))
);
-- create index "vs_andon_calls_card_idx" to table: "vs_andon_calls"
CREATE INDEX "vs_andon_calls_card_idx" ON "vs_andon_calls" ("job_card_id", "raised_at");
-- create index "vs_andon_calls_open_idx" to table: "vs_andon_calls"
CREATE INDEX "vs_andon_calls_open_idx" ON "vs_andon_calls" ("raised_at") WHERE (resolved_at IS NULL);
-- create index "vs_andon_calls_problem_idx" to table: "vs_andon_calls"
CREATE INDEX "vs_andon_calls_problem_idx" ON "vs_andon_calls" ("problem_id");
-- create index "vs_andon_calls_reason_idx" to table: "vs_andon_calls"
CREATE INDEX "vs_andon_calls_reason_idx" ON "vs_andon_calls" ("reason_id");
-- set comment to table: "vs_andon_calls"
COMMENT ON TABLE "vs_andon_calls" IS 'Calls for help on a job card (andon). Written only by vs_raise_andon / vs_acknowledge_andon / vs_resolve_andon.';
-- enable row-level security for "vs_andon_calls" table
ALTER TABLE "vs_andon_calls" ENABLE ROW LEVEL SECURITY;

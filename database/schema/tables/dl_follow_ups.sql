-- atlas:import dl_sales.sql

-- create "dl_follow_ups" table
CREATE TABLE "dl_follow_ups" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "sale_id" uuid NOT NULL,
  "due_on" date NULL,
  "how" text NOT NULL,
  "result" text NOT NULL,
  "note" text NULL,
  "recorded_by" uuid NULL DEFAULT auth.uid(),
  "recorded_at" timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY ("id"),
  CONSTRAINT "dl_follow_ups_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "dl_sales" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "dl_follow_ups_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "dl_follow_ups_how_check" CHECK (how = ANY (ARRAY['call'::text, 'whatsapp'::text, 'visit'::text])),
  CONSTRAINT "dl_follow_ups_result_check" CHECK (result = ANY (ARRAY['ok'::text, 'problem'::text, 'no_answer'::text, 'stop'::text])),
  CONSTRAINT "dl_follow_ups_note_check" CHECK ((length(note) <= 500) AND ((result <> 'problem'::text) OR (length(btrim(note)) >= 1)))
);
-- create index "dl_follow_ups_sale_id_idx" to table: "dl_follow_ups"
CREATE INDEX "dl_follow_ups_sale_id_idx" ON "dl_follow_ups" ("sale_id", "recorded_at");
-- set comment to table: "dl_follow_ups"
COMMENT ON TABLE "dl_follow_ups" IS 'Dealers: every contact with a customer after the sale: ok, problem (with what), no_answer (stays due) or stop (the customer does not want to be contacted). Never changed. Read and written only by the dl_ functions.';
-- enable row-level security for "dl_follow_ups" table
ALTER TABLE "dl_follow_ups" ENABLE ROW LEVEL SECURITY;

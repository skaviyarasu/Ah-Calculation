-- create "battery_optimization_jobs" table
CREATE TABLE "battery_optimization_jobs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "serial_number" text NOT NULL,
  "customer_name" text NULL,
  "job_card" text NULL,
  "job_date" date NULL,
  "battery_spec" text NULL,
  "series_count" integer NOT NULL DEFAULT 13,
  "parallel_count" integer NOT NULL DEFAULT 7,
  "tolerance" integer NOT NULL DEFAULT 20,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "status" text NOT NULL DEFAULT 'draft',
  "verified_by" uuid NULL,
  "verification_notes" text NULL,
  "verified_at" timestamptz NULL,
  "cell_data" jsonb NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "battery_optimization_jobs_serial_number_key" UNIQUE ("serial_number"),
  CONSTRAINT "battery_optimization_jobs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "battery_optimization_jobs_verified_by_fkey" FOREIGN KEY ("verified_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "battery_optimization_jobs_status_check" CHECK (status = ANY (ARRAY['draft'::text, 'pending_review'::text, 'needs_modification'::text, 'approved'::text, 'rejected'::text]))
);
-- create index "battery_optimization_jobs_cell_data_idx" to table: "battery_optimization_jobs"
CREATE INDEX "battery_optimization_jobs_cell_data_idx" ON "battery_optimization_jobs" USING GIN ("cell_data");
-- create index "battery_optimization_jobs_created_at_idx" to table: "battery_optimization_jobs"
CREATE INDEX "battery_optimization_jobs_created_at_idx" ON "battery_optimization_jobs" ("created_at" DESC);
-- create index "battery_optimization_jobs_serial_number_idx" to table: "battery_optimization_jobs"
CREATE INDEX "battery_optimization_jobs_serial_number_idx" ON "battery_optimization_jobs" ("serial_number");
-- create index "battery_optimization_jobs_status_idx" to table: "battery_optimization_jobs"
CREATE INDEX "battery_optimization_jobs_status_idx" ON "battery_optimization_jobs" ("status");
-- create index "battery_optimization_jobs_user_id_idx" to table: "battery_optimization_jobs"
CREATE INDEX "battery_optimization_jobs_user_id_idx" ON "battery_optimization_jobs" ("user_id");
-- create index "battery_optimization_jobs_verified_by_idx" to table: "battery_optimization_jobs"
CREATE INDEX "battery_optimization_jobs_verified_by_idx" ON "battery_optimization_jobs" ("verified_by");
-- set comment to column: "cell_data" on table: "battery_optimization_jobs"
COMMENT ON COLUMN "battery_optimization_jobs"."cell_data" IS 'Stores entire cell grid as JSONB: {"grid": [{"row": 0, "cells": [{"ah": 100, "v": 3.2}, ...]}, ...]}';
-- enable row-level security for "battery_optimization_jobs" table
ALTER TABLE "battery_optimization_jobs" ENABLE ROW LEVEL SECURITY;

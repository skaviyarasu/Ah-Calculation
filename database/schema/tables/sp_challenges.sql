-- atlas:import sp_leads.sql

-- create "sp_challenges" table
CREATE TABLE "sp_challenges" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "owner_id" uuid NOT NULL DEFAULT auth.uid(),
  "lead_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "detail" text NOT NULL,
  "raised" boolean NOT NULL DEFAULT false,
  "raised_at" timestamptz NULL,
  "admin_reply" text NULL,
  "replied_by" uuid NULL,
  "replied_at" timestamptz NULL,
  "status" text NOT NULL DEFAULT 'open',
  "resolved_by" uuid NULL,
  "resolved_at" timestamptz NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_challenges_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "sp_challenges_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "sp_leads" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_challenges_replied_by_fkey" FOREIGN KEY ("replied_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_challenges_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_challenges_kind_check" CHECK (kind = ANY (ARRAY['price'::text, 'competitor'::text, 'credit'::text, 'stock'::text, 'product'::text, 'other'::text])),
  CONSTRAINT "sp_challenges_detail_check" CHECK ((length(btrim(detail)) >= 1) AND (length(detail) <= 500)),
  CONSTRAINT "sp_challenges_admin_reply_check" CHECK (length(admin_reply) <= 500),
  CONSTRAINT "sp_challenges_status_check" CHECK (status = ANY (ARRAY['open'::text, 'resolved'::text]))
);
CREATE INDEX "sp_challenges_lead_id_idx" ON "sp_challenges" ("lead_id");
CREATE INDEX "sp_challenges_status_raised_idx" ON "sp_challenges" ("status", "raised");
COMMENT ON TABLE "sp_challenges" IS 'A challenge on a lead (price, competitor, credit, stock, product, other), optionally raised to the admin, who replies; open or resolved (KAN-147).';
-- enable row-level security for "sp_challenges" table
ALTER TABLE "sp_challenges" ENABLE ROW LEVEL SECURITY;

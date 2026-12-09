-- create "cell_grouping_devices" table
CREATE TABLE "cell_grouping_devices" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "key_hash" text NOT NULL,
  "name" text NOT NULL,
  "asset_tag" text NULL,
  "mac_address" text NULL,
  "status" text NOT NULL DEFAULT 'pending',
  "user_agent" text NULL,
  "requested_by" uuid NULL DEFAULT auth.uid(),
  "requested_by_email" text NULL,
  "requested_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "decided_by" uuid NULL,
  "decided_by_email" text NULL,
  "decided_at" timestamptz NULL,
  "revoked_by" uuid NULL,
  "revoked_by_email" text NULL,
  "revoked_at" timestamptz NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "cell_grouping_devices_key_hash_key" UNIQUE ("key_hash"),
  CONSTRAINT "cell_grouping_devices_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "cell_grouping_devices_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "cell_grouping_devices_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "cell_grouping_devices_status_check" CHECK (status = ANY (ARRAY['pending'::text, 'active'::text, 'rejected'::text, 'revoked'::text]))
);
-- set comment to table: "cell_grouping_devices"
COMMENT ON TABLE "cell_grouping_devices" IS 'Devices approved for Group cells (hash of a browser key). Approval switches on with the first approved device. Revoke/reject is final for a key.';
-- enable row-level security for "cell_grouping_devices" table
ALTER TABLE "cell_grouping_devices" ENABLE ROW LEVEL SECURITY;

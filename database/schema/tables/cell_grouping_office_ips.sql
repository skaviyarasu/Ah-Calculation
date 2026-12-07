-- create "cell_grouping_office_ips" table
CREATE TABLE "cell_grouping_office_ips" (
  "ip_range" cidr NOT NULL,
  "label" text NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("ip_range"),
  CONSTRAINT "cell_grouping_office_ips_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION
);
-- set comment to table: "cell_grouping_office_ips"
COMMENT ON TABLE "cell_grouping_office_ips" IS 'Public IPs/ranges of the office network. Group cells works only from these (admins exempt). Empty = restriction off.';
-- enable row-level security for "cell_grouping_office_ips" table
ALTER TABLE "cell_grouping_office_ips" ENABLE ROW LEVEL SECURITY;

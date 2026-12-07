-- atlas:import ../functions/update_timestamp.sql
-- atlas:import ../tables/organizations.sql

-- create trigger "organizations_set_updated_at"
CREATE TRIGGER "organizations_set_updated_at" BEFORE UPDATE ON "organizations" FOR EACH ROW EXECUTE FUNCTION "update_timestamp"();

-- atlas:import ../functions/update_timestamp.sql
-- atlas:import ../tables/branches.sql

-- create trigger "branches_set_updated_at"
CREATE TRIGGER "branches_set_updated_at" BEFORE UPDATE ON "branches" FOR EACH ROW EXECUTE FUNCTION "update_timestamp"();

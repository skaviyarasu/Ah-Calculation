-- atlas:import ../functions/update_timestamp.sql
-- atlas:import ../tables/user_branch_map.sql

-- create trigger "user_branch_map_set_updated_at"
CREATE TRIGGER "user_branch_map_set_updated_at" BEFORE UPDATE ON "user_branch_map" FOR EACH ROW EXECUTE FUNCTION "update_timestamp"();

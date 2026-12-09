-- atlas:import ../functions/update_updated_at_column.sql
-- atlas:import ../tables/user_roles.sql

-- create trigger "update_user_roles_updated_at"
CREATE TRIGGER "update_user_roles_updated_at" BEFORE UPDATE ON "user_roles" FOR EACH ROW EXECUTE FUNCTION "update_updated_at_column"();

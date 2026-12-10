-- atlas:import ../functions/vs_shop_calendars_before_write.sql
-- atlas:import ../tables/vs_shop_calendars.sql

-- create trigger "vs_shop_calendars_before_write"
CREATE TRIGGER "vs_shop_calendars_before_write" BEFORE DELETE OR INSERT OR UPDATE ON "vs_shop_calendars" FOR EACH ROW EXECUTE FUNCTION "vs_shop_calendars_before_write"();

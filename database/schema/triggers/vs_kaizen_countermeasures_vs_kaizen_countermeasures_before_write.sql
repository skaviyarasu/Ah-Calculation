-- atlas:import ../functions/vs_kaizen_countermeasures_before_write.sql
-- atlas:import ../tables/vs_kaizen_countermeasures.sql

-- create trigger "vs_kaizen_countermeasures_before_write"
CREATE TRIGGER "vs_kaizen_countermeasures_before_write" BEFORE DELETE OR INSERT OR UPDATE ON "vs_kaizen_countermeasures" FOR EACH ROW EXECUTE FUNCTION "vs_kaizen_countermeasures_before_write"();

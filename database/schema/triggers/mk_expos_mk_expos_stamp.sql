-- atlas:import ../functions/mk_expos_stamp.sql
-- atlas:import ../tables/mk_expos.sql

-- create trigger "mk_expos_stamp"
CREATE TRIGGER "mk_expos_stamp" BEFORE UPDATE ON "mk_expos" FOR EACH ROW EXECUTE FUNCTION "mk_expos_stamp"();

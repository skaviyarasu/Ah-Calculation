-- atlas:import ../functions/dl_keep_warranty.sql
-- atlas:import ../tables/bi_dispatch_lines.sql

-- create trigger "bi_dispatch_lines_keep_warranty"
CREATE TRIGGER "bi_dispatch_lines_keep_warranty" BEFORE UPDATE ON "bi_dispatch_lines" FOR EACH ROW WHEN ((old.replacement_months IS DISTINCT FROM new.replacement_months) OR (old.service_months IS DISTINCT FROM new.service_months)) EXECUTE FUNCTION "dl_keep_warranty"();

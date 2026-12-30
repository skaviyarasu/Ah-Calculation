-- atlas:import ../functions/sm_follow_work_order.sql

-- create trigger "sm_follow_work_order"
CREATE TRIGGER "sm_follow_work_order" AFTER UPDATE OF "status" ON "mf_work_orders" FOR EACH ROW WHEN ((new.status = 'cancelled'::text) AND (old.status IS DISTINCT FROM new.status)) EXECUTE FUNCTION "sm_follow_work_order"();

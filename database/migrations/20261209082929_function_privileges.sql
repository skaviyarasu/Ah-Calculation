-- KAN-80: function privileges that the baseline migration does not carry.
-- Atlas does not track GRANT / REVOKE in this project (permissions mode is off), so they are
-- written by hand here, as numbered files 05, 12, 19, 20, 22, 23 and 25 did. Every statement is
-- idempotent: safe on the hosted project, which already has them from those files.
-- Postgres lets PUBLIC execute new functions and Supabase also grants them to anon; these
-- functions are for signed-in users only (they still check roles, office and device themselves).

-- 12: admin user directory (also revoked from anon: it is admin-only)
REVOKE ALL ON FUNCTION public.admin_get_all_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_all_users() TO authenticated, service_role;

-- 23 and 25: Cell Grouping
REVOKE EXECUTE ON FUNCTION public.current_user_has_any_permission(text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.request_client_ip() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cell_grouping_request_from_office() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cell_grouping_office_status() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cell_grouping_key_hash(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cell_grouping_device_approval_on() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cell_grouping_access_problem(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cell_grouping_device_status(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cell_grouping_request_device(text, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cell_grouping_decide_device(uuid, text, text, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cell_grouping_published_rules(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cell_grouping_record_run(text, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cell_grouping_run_upload_allowed(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cell_grouping_latest_rules_id(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cell_grouping_run_needs_rerun(public.cell_grouping_runs) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cell_grouping_rerun_candidates(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cell_grouping_rerun_read_allowed(text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.current_user_has_any_permission(text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.request_client_ip() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cell_grouping_request_from_office() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cell_grouping_office_status() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cell_grouping_key_hash(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cell_grouping_device_approval_on() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cell_grouping_access_problem(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cell_grouping_device_status(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cell_grouping_request_device(text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cell_grouping_decide_device(uuid, text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cell_grouping_published_rules(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cell_grouping_record_run(text, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cell_grouping_run_upload_allowed(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cell_grouping_latest_rules_id(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cell_grouping_run_needs_rerun(public.cell_grouping_runs) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cell_grouping_rerun_candidates(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cell_grouping_rerun_read_allowed(text) TO authenticated, service_role;

-- 05, 20, 22: kept as granted there (also reachable through PUBLIC)
GRANT EXECUTE ON FUNCTION public.submit_job_for_review(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_job(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_modification(uuid, text) TO authenticated;

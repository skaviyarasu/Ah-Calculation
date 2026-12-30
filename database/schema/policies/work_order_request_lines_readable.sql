-- atlas:import ../tables/mf_request_lines.sql

-- create policy "Work order request lines readable"
CREATE POLICY "Work order request lines readable" ON "mf_request_lines" AS PERMISSIVE FOR SELECT TO PUBLIC USING (EXISTS (SELECT 1 FROM mf_requests r WHERE (r.id = mf_request_lines.request_id)));

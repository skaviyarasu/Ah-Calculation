-- Supabase Storage setup for Cell Grouping: the private bucket and its policies.
-- Supabase owns the `storage` schema, so Atlas does not manage these; run this file
-- by hand (SQL Editor or psql) on a NEW database, after `atlas migrate apply`.
-- The hosted project already has them (from migrations 21, 22, 25). Safe to re-run.
-- If you change one of these policies, change it here too.

INSERT INTO storage.buckets (id, name, public)
VALUES ('cell-grouping-runs', 'cell-grouping-runs', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Run files uploaded by processors" ON storage.objects;
CREATE POLICY "Run files uploaded by processors" ON storage.objects
  AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((bucket_id = 'cell-grouping-runs'::text) AND public.cell_grouping_run_upload_allowed(name));

DROP POLICY IF EXISTS "Run files read by admins" ON storage.objects;
CREATE POLICY "Run files read by admins" ON storage.objects
  AS PERMISSIVE FOR SELECT TO authenticated
  USING ((bucket_id = 'cell-grouping-runs'::text) AND public.cell_grouping_is_admin());  -- KAN-167: Administrator or admin_cell_grading

DROP POLICY IF EXISTS "Rerun reports read by processors" ON storage.objects;
CREATE POLICY "Rerun reports read by processors" ON storage.objects
  AS PERMISSIVE FOR SELECT TO authenticated
  USING ((bucket_id = 'cell-grouping-runs'::text) AND public.cell_grouping_rerun_read_allowed(name));

-- Photos of failed inspection checks (private; needs vs_check_photo_allowed)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('service-check-photos', 'service-check-photos', false, 3145728, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
DROP POLICY IF EXISTS "Check photos added" ON storage.objects;
CREATE POLICY "Check photos added" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'service-check-photos' AND public.vs_check_photo_allowed(name, true));
DROP POLICY IF EXISTS "Check photos read" ON storage.objects;
CREATE POLICY "Check photos read" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'service-check-photos' AND public.vs_check_photo_allowed(name, false));

-- Photos of signed warranty cards (private; needs dl_card_allowed)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('dealer-warranty-cards', 'dealer-warranty-cards', false, 3145728, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
DROP POLICY IF EXISTS "Warranty cards added" ON storage.objects;
CREATE POLICY "Warranty cards added" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'dealer-warranty-cards' AND public.dl_card_allowed(name, true));
DROP POLICY IF EXISTS "Warranty cards read" ON storage.objects;
CREATE POLICY "Warranty cards read" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'dealer-warranty-cards' AND public.dl_card_allowed(name, false));

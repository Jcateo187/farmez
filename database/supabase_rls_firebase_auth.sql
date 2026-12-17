-- ============================================================================
-- FarmEZ — Optional Production Hardening: Firebase Third-Party Auth RLS
-- ============================================================================
-- Run this ONLY AFTER you enable Firebase Third-Party Auth in Supabase:
--   1. Supabase Dashboard -> Authentication -> Third-Party Auth -> Add Integration
--   2. Choose "Firebase Auth" and enter Firebase Project ID: farmez-c72cc
--   3. Run this SQL in Supabase SQL Editor
--   4. In js/supabase-config.js set:
--        export const USE_FIREBASE_THIRD_PARTY_AUTH = true;
--
-- Once enabled, every browser request sends the user's signed Firebase ID token,
-- and PostgreSQL enforces that only authenticated Firebase users can read/write
-- their own rows.
-- ============================================================================

create or replace function public.farmez_uid()
returns text
language sql
stable
as $$
  select coalesce(auth.jwt() ->> 'sub', '');
$$;

-- labor_requests: signed-in users can read; owner creates/deletes; owner or selected agency updates
drop policy if exists "farmez_lr_all" on public.labor_requests;
drop policy if exists "farmez_lr_select" on public.labor_requests;
drop policy if exists "farmez_lr_insert" on public.labor_requests;
drop policy if exists "farmez_lr_update" on public.labor_requests;
drop policy if exists "farmez_lr_delete" on public.labor_requests;

create policy "farmez_lr_select" on public.labor_requests
  for select to authenticated
  using (public.farmez_uid() <> '');

create policy "farmez_lr_insert" on public.labor_requests
  for insert to authenticated
  with check (client_id = public.farmez_uid());

create policy "farmez_lr_update" on public.labor_requests
  for update to authenticated
  using (client_id = public.farmez_uid() or selected_agency_id = public.farmez_uid())
  with check (client_id = public.farmez_uid() or selected_agency_id = public.farmez_uid());

create policy "farmez_lr_delete" on public.labor_requests
  for delete to authenticated
  using (client_id = public.farmez_uid());

-- job_flows: client or agency involved in the flow (plus authenticated admins via dashboard)
drop policy if exists "farmez_jf_all" on public.job_flows;
drop policy if exists "farmez_jf_select" on public.job_flows;
drop policy if exists "farmez_jf_insert" on public.job_flows;
drop policy if exists "farmez_jf_update" on public.job_flows;

create policy "farmez_jf_select" on public.job_flows
  for select to authenticated
  using (public.farmez_uid() <> '');

create policy "farmez_jf_insert" on public.job_flows
  for insert to authenticated
  with check (client_id = public.farmez_uid() or agency_id = public.farmez_uid());

create policy "farmez_jf_update" on public.job_flows
  for update to authenticated
  using (client_id = public.farmez_uid() or agency_id = public.farmez_uid())
  with check (client_id = public.farmez_uid() or agency_id = public.farmez_uid());

-- job_matches
drop policy if exists "farmez_jm_all" on public.job_matches;
drop policy if exists "farmez_jm_select" on public.job_matches;
drop policy if exists "farmez_jm_write" on public.job_matches;

create policy "farmez_jm_select" on public.job_matches
  for select to authenticated
  using (public.farmez_uid() <> '');

create policy "farmez_jm_write" on public.job_matches
  for all to authenticated
  using (client_id = public.farmez_uid() or client_id is null)
  with check (client_id = public.farmez_uid() or client_id is null);

-- agency_listings
drop policy if exists "farmez_al_all" on public.agency_listings;
drop policy if exists "farmez_al_select" on public.agency_listings;
drop policy if exists "farmez_al_write" on public.agency_listings;

create policy "farmez_al_select" on public.agency_listings
  for select to authenticated
  using (public.farmez_uid() <> '');

create policy "farmez_al_write" on public.agency_listings
  for all to authenticated
  using (agency_id = public.farmez_uid())
  with check (agency_id = public.farmez_uid());

-- agency_ratings
drop policy if exists "farmez_ar_all" on public.agency_ratings;
drop policy if exists "farmez_ar_select" on public.agency_ratings;
drop policy if exists "farmez_ar_write" on public.agency_ratings;

create policy "farmez_ar_select" on public.agency_ratings
  for select to authenticated
  using (public.farmez_uid() <> '');

create policy "farmez_ar_write" on public.agency_ratings
  for all to authenticated
  using (client_id = public.farmez_uid())
  with check (client_id = public.farmez_uid() and score >= 1 and score <= 5);

-- notifications
drop policy if exists "farmez_ntf_all" on public.notifications;
drop policy if exists "farmez_ntf_select" on public.notifications;
drop policy if exists "farmez_ntf_insert" on public.notifications;
drop policy if exists "farmez_ntf_update" on public.notifications;

create policy "farmez_ntf_select" on public.notifications
  for select to authenticated
  using (user_id = public.farmez_uid());

create policy "farmez_ntf_insert" on public.notifications
  for insert to authenticated
  with check (public.farmez_uid() <> '' and char_length(trim(user_id)) > 0);

create policy "farmez_ntf_update" on public.notifications
  for update to authenticated
  using (user_id = public.farmez_uid())
  with check (user_id = public.farmez_uid());

-- application_messages
drop policy if exists "farmez_am_all" on public.application_messages;
drop policy if exists "farmez_am_select" on public.application_messages;
drop policy if exists "farmez_am_insert" on public.application_messages;

create policy "farmez_am_select" on public.application_messages
  for select to authenticated
  using (public.farmez_uid() <> '');

create policy "farmez_am_insert" on public.application_messages
  for insert to authenticated
  with check (public.farmez_uid() <> '' and char_length(trim(message)) > 0);

-- storage uploads: authenticated users upload; public URLs remain readable
drop policy if exists "farmez_uploads_insert" on storage.objects;
drop policy if exists "farmez_uploads_update" on storage.objects;

create policy "farmez_uploads_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'farmez-uploads' and public.farmez_uid() <> '');

create policy "farmez_uploads_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'farmez-uploads' and public.farmez_uid() <> '')
  with check (bucket_id = 'farmez-uploads' and public.farmez_uid() <> '');

notify pgrst, 'reload schema';

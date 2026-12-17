-- ============================================================================
-- FarmEZ — Supabase PostgreSQL Schema & Storage Setup
-- ============================================================================
-- Architecture:
--   • Firebase keeps Auth, user profiles (clients/agencies/workers/admins),
--     and DSS matching rules/catalog (firestore.rules, farmez-matching-config.js).
--   • Supabase stores all high-volume user input & uploads:
--       1. labor_requests        (client job postings)
--       2. job_flows             (client <-> agency job lifecycle, offers, chat, settlement)
--       3. job_matches           (DSS matching outputs)
--       4. agency_listings       (agency service/crew listings)
--       5. agency_ratings        (client ratings of agencies)
--       6. notifications         (in-app notifications)
--       7. application_messages  (verification chat messages)
--       8. Storage bucket: farmez-uploads (IDs, clearances, contracts, payment proofs)
--
-- How to apply:
--   1. Open Supabase Dashboard -> SQL Editor -> New query
--   2. Paste this entire file and click "Run"
--   3. Open http://localhost:8000/supabase-check.html to verify PASS on all checks.
--
-- Optional production hardening:
--   After enabling Firebase Third-Party Auth in Supabase Dashboard
--   (Authentication -> Third-Party Auth -> Add Firebase -> Project ID: farmez-c72cc),
--   run database/supabase_rls_firebase_auth.sql and set
--   USE_FIREBASE_THIRD_PARTY_AUTH = true in js/supabase-config.js.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Shared updated_at trigger function
-- ----------------------------------------------------------------------------
create or replace function public.farmez_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. labor_requests (Client Job Postings)
-- ----------------------------------------------------------------------------
create table if not exists public.labor_requests (
  id                       text primary key,
  client_id                text not null,
  title                    text not null,
  work_type                text not null default '',
  skills                   jsonb not null default '[]'::jsonb,
  farm_category            text not null default '',
  workers_needed           integer not null default 1 check (workers_needed >= 1),
  workers_assigned         integer not null default 0 check (workers_assigned >= 0),
  deployment_status        text not null default 'Not Yet Assigned',
  location                 text not null default '',
  farm_sites               jsonb not null default '[]'::jsonb,
  worker_distribution_mode text not null default 'per_farm_quota',
  latitude                 double precision,
  longitude                double precision,
  start_date               text,
  end_date                 text,
  start_time               text,
  end_time                 text,
  duration_weeks           integer not null default 1,
  hourly_rate              numeric(10, 2),
  experience_years         integer not null default 0,
  notes                    text not null default '',
  status                   text not null default 'Matching Agencies',
  match_note               text,
  selected_agency_id       text,
  extra                    jsonb not null default '{}'::jsonb,
  date_posted              timestamptz not null default now(),
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create index if not exists idx_lr_client_id
  on public.labor_requests (client_id);
create index if not exists idx_lr_status
  on public.labor_requests (status);
create index if not exists idx_lr_selected_agency_id
  on public.labor_requests (selected_agency_id);
create index if not exists idx_lr_created_at_desc
  on public.labor_requests (created_at desc);

drop trigger if exists trg_labor_requests_updated_at on public.labor_requests;
create trigger trg_labor_requests_updated_at
  before update on public.labor_requests
  for each row execute function public.farmez_set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. job_flows (Client <-> Agency Job Request Lifecycle)
-- ----------------------------------------------------------------------------
create table if not exists public.job_flows (
  id           text primary key,
  job_id       text,
  client_id    text,
  client_name  text,
  agency_id    text,
  agency_name  text,
  job_title    text,
  flow_status  text,
  payload      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists idx_jf_client_id
  on public.job_flows (client_id);
create index if not exists idx_jf_agency_id
  on public.job_flows (agency_id);
create index if not exists idx_jf_job_id
  on public.job_flows (job_id);
create index if not exists idx_jf_flow_status
  on public.job_flows (flow_status);
create index if not exists idx_jf_client_name_lower
  on public.job_flows (lower(client_name));
create index if not exists idx_jf_agency_name_lower
  on public.job_flows (lower(agency_name));
create index if not exists idx_jf_updated_at_desc
  on public.job_flows (updated_at desc);

drop trigger if exists trg_job_flows_updated_at on public.job_flows;
create trigger trg_job_flows_updated_at
  before update on public.job_flows
  for each row execute function public.farmez_set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. job_matches (DSS Matching Results)
-- ----------------------------------------------------------------------------
create table if not exists public.job_matches (
  id                  text primary key,
  labor_request_id    text not null,
  agency_id           text not null,
  agency_name         text,
  client_id           text,
  compatibility_score numeric(6, 4) not null default 0,
  match_rank          integer not null default 0,
  distance_km         numeric(8, 2),
  qualified_workers   integer not null default 0,
  soft_fallback       boolean not null default false,
  breakdown           jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now()
);

create unique index if not exists uq_jm_request_agency
  on public.job_matches (labor_request_id, agency_id);
create index if not exists idx_jm_labor_request_id
  on public.job_matches (labor_request_id);
create index if not exists idx_jm_agency_id
  on public.job_matches (agency_id);
create index if not exists idx_jm_client_id
  on public.job_matches (client_id);

-- ----------------------------------------------------------------------------
-- 4. agency_listings (Agency Crew / Service Listings)
-- ----------------------------------------------------------------------------
create table if not exists public.agency_listings (
  id                text primary key,
  agency_id         text not null,
  title             text not null,
  description       text not null default '',
  service_types     jsonb not null default '[]'::jsonb,
  workers_available integer not null default 0 check (workers_available >= 0),
  hourly_rate_min   numeric(10, 2),
  hourly_rate_max   numeric(10, 2),
  service_area      text not null default '',
  latitude          double precision,
  longitude         double precision,
  status            text not null default 'active',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists idx_al_agency_id
  on public.agency_listings (agency_id);
create index if not exists idx_al_status
  on public.agency_listings (status);

drop trigger if exists trg_agency_listings_updated_at on public.agency_listings;
create trigger trg_agency_listings_updated_at
  before update on public.agency_listings
  for each row execute function public.farmez_set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. agency_ratings (Client Ratings of Agencies)
-- ----------------------------------------------------------------------------
create table if not exists public.agency_ratings (
  id          text primary key,
  client_id   text not null,
  agency_id   text not null,
  job_id      text not null,
  client_name text not null default '',
  score       numeric(3, 2) not null check (score >= 1 and score <= 5),
  comment     text not null default '',
  rated_at    timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists idx_ar_agency_id
  on public.agency_ratings (agency_id);
create index if not exists idx_ar_client_id
  on public.agency_ratings (client_id);
create index if not exists idx_ar_job_id
  on public.agency_ratings (job_id);

drop trigger if exists trg_agency_ratings_updated_at on public.agency_ratings;
create trigger trg_agency_ratings_updated_at
  before update on public.agency_ratings
  for each row execute function public.farmez_set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. notifications (In-app Alerts)
-- ----------------------------------------------------------------------------
create table if not exists public.notifications (
  id             text primary key,
  user_id        text not null,
  recipient_type text not null default '',
  title          text not null check (char_length(title) <= 200),
  message        text not null default '' check (char_length(message) <= 2000),
  category       text not null default 'system',
  ref_id         text not null default '',
  read           boolean not null default false,
  read_at        timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists idx_ntf_user_created
  on public.notifications (user_id, created_at desc);
create index if not exists idx_ntf_user_unread
  on public.notifications (user_id) where read = false;

drop trigger if exists trg_notifications_updated_at on public.notifications;
create trigger trg_notifications_updated_at
  before update on public.notifications
  for each row execute function public.farmez_set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. application_messages (Admin <-> Applicant Verification Messages)
-- ----------------------------------------------------------------------------
create table if not exists public.application_messages (
  id          text primary key,
  user_id     text not null,
  user_role   text not null default '',
  sender_role text not null default '',
  message     text not null check (char_length(message) > 0 and char_length(message) <= 4000),
  created_at  timestamptz not null default now()
);

create index if not exists idx_am_user_role_created
  on public.application_messages (user_id, user_role, created_at asc);

-- ----------------------------------------------------------------------------
-- 8. Row Level Security (Hybrid Firebase Auth bridge mode)
--    These policies allow FarmEZ browser sessions (authenticated in Firebase Auth)
--    to read/write right away. To lock down RLS to verified Firebase JWTs,
--    enable Firebase Third-Party Auth in Supabase and run
--    database/supabase_rls_firebase_auth.sql.
-- ----------------------------------------------------------------------------
alter table public.labor_requests       enable row level security;
alter table public.job_flows            enable row level security;
alter table public.job_matches          enable row level security;
alter table public.agency_listings      enable row level security;
alter table public.agency_ratings       enable row level security;
alter table public.notifications        enable row level security;
alter table public.application_messages enable row level security;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on
  public.labor_requests,
  public.job_flows,
  public.job_matches,
  public.agency_listings,
  public.agency_ratings,
  public.notifications,
  public.application_messages
to anon, authenticated;

-- labor_requests
drop policy if exists "farmez_lr_all" on public.labor_requests;
create policy "farmez_lr_all" on public.labor_requests
  for all to anon, authenticated
  using (true)
  with check (char_length(trim(client_id)) > 0 and char_length(trim(title)) > 0);

-- job_flows
drop policy if exists "farmez_jf_all" on public.job_flows;
create policy "farmez_jf_all" on public.job_flows
  for all to anon, authenticated
  using (true)
  with check (char_length(trim(id)) > 0);

-- job_matches
drop policy if exists "farmez_jm_all" on public.job_matches;
create policy "farmez_jm_all" on public.job_matches
  for all to anon, authenticated
  using (true)
  with check (char_length(trim(labor_request_id)) > 0 and char_length(trim(agency_id)) > 0);

-- agency_listings
drop policy if exists "farmez_al_all" on public.agency_listings;
create policy "farmez_al_all" on public.agency_listings
  for all to anon, authenticated
  using (true)
  with check (char_length(trim(agency_id)) > 0 and char_length(trim(title)) > 0);

-- agency_ratings
drop policy if exists "farmez_ar_all" on public.agency_ratings;
create policy "farmez_ar_all" on public.agency_ratings
  for all to anon, authenticated
  using (true)
  with check (score >= 1 and score <= 5);

-- notifications
drop policy if exists "farmez_ntf_all" on public.notifications;
create policy "farmez_ntf_all" on public.notifications
  for all to anon, authenticated
  using (true)
  with check (char_length(trim(user_id)) > 0);

-- application_messages
drop policy if exists "farmez_am_all" on public.application_messages;
create policy "farmez_am_all" on public.application_messages
  for all to anon, authenticated
  using (true)
  with check (char_length(trim(user_id)) > 0 and char_length(trim(message)) > 0);

-- ----------------------------------------------------------------------------
-- 9. Supabase Storage Bucket: farmez-uploads (5 MB limit, images & PDFs)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'farmez-uploads',
  'farmez-uploads',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']
)
on conflict (id) do update
set public             = excluded.public,
    file_size_limit    = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "farmez_uploads_read" on storage.objects;
create policy "farmez_uploads_read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'farmez-uploads');

drop policy if exists "farmez_uploads_insert" on storage.objects;
create policy "farmez_uploads_insert" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'farmez-uploads');

drop policy if exists "farmez_uploads_update" on storage.objects;
create policy "farmez_uploads_update" on storage.objects
  for update to anon, authenticated
  using (bucket_id = 'farmez-uploads')
  with check (bucket_id = 'farmez-uploads');

-- ----------------------------------------------------------------------------
-- 10. Enable Supabase Realtime on live-updating tables (idempotent)
-- ----------------------------------------------------------------------------
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'labor_requests',
    'job_flows',
    'notifications',
    'application_messages'
  ]
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end
$$;

-- Ensure PostgREST refreshes its schema cache immediately
notify pgrst, 'reload schema';

-- =============================================================================
-- Tazdeed — Slim Supabase Fast Public Cache & Media CDN Schema
-- Schema Version: 2.0.0
-- Single Source of Truth: /supabase/schema.sql
--
-- Architecture:
--   • MAIN BACKEND (100% Source of Truth): Google Sheet + Google Drive (via Apps Script Web App)
--     Holds ALL private academy records (students, guardians, links, onboarding requests,
--     sessions, homework, progress reports, payments, sync logs, hashed credentials)
--     AND master copies of public catalog & files.
--   • SUPABASE (Fast Public Read & Media Cache ONLY):
--     Holds ONLY 4 slim public catalog tables + 1 public media bucket (`tazdeed-media`)
--     so `tazdeed.com` loads globally in milliseconds with zero private data stored here.
--
-- Features:
--   1. 100% Idempotent (safe to re-run anytime without losing data)
--   2. Empty tables only (NO demo/seed rows inserted)
--   3. Automatic `updated_at` UTC trigger on every public cache table
--   4. Public read-only Row-Level Security (RLS); writes strictly via server `SUPABASE_SECRET_KEY`
--   5. Public Media Storage Bucket (`tazdeed-media`) for course covers, teacher portraits & branding
-- =============================================================================

-- 1. Automatic `updated_at` UTC Trigger Helper
create or replace function public.tazdeed_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  if new.updated_at is null or (tg_op = 'UPDATE' and new.updated_at = old.updated_at) then
    new.updated_at = now();
  end if;
  return new;
end;
$$;

-- 2. Public Catalog Tables (ONLY 4 Tables — Zero Private User Data)
create table if not exists public.courses (
  id text primary key,
  slug text unique not null,
  sort_order integer not null default 0,
  image_url text,
  focus_areas jsonb not null default '[]'::jsonb,
  onboarding_flow text not null default 'trial_then_subscribe',
  flow_config jsonb not null default '{}'::jsonb,
  is_published boolean not null default true,
  translations jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.packages (
  id text primary key,
  slug text unique not null,
  monthly_fee_usd numeric(10,2) not null default 0,
  sessions_per_week integer not null default 2,
  minutes_per_session integer not null default 30,
  featured boolean not null default false,
  onboarding_flow text not null default 'trial_then_subscribe',
  flow_config jsonb not null default '{}'::jsonb,
  is_published boolean not null default true,
  translations jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.teachers (
  id text primary key,
  name text not null,
  email text unique not null,
  avatar_url text,
  is_hafiz boolean not null default false,
  languages jsonb not null default '[]'::jsonb,
  timezone text not null default 'Asia/Dhaka',
  specialties jsonb not null default '[]'::jsonb,
  weekly_availability jsonb not null default '[]'::jsonb,
  translations jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.public_site_settings (
  key text primary key,
  value_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 3. Performance Indexes
create index if not exists idx_courses_sort_order on public.courses (sort_order);
create index if not exists idx_courses_published on public.courses (is_published);
create index if not exists idx_packages_published on public.packages (is_published);

-- 4. Automatic `updated_at` Triggers
drop trigger if exists trg_courses_updated_at on public.courses;
create trigger trg_courses_updated_at before insert or update on public.courses
  for each row execute function public.tazdeed_set_updated_at();

drop trigger if exists trg_packages_updated_at on public.packages;
create trigger trg_packages_updated_at before insert or update on public.packages
  for each row execute function public.tazdeed_set_updated_at();

drop trigger if exists trg_teachers_updated_at on public.teachers;
create trigger trg_teachers_updated_at before insert or update on public.teachers
  for each row execute function public.tazdeed_set_updated_at();

drop trigger if exists trg_public_site_settings_updated_at on public.public_site_settings;
create trigger trg_public_site_settings_updated_at before insert or update on public.public_site_settings
  for each row execute function public.tazdeed_set_updated_at();

-- 5. Strict Row-Level Security (Public Read-Only; Writes Strictly Server-Side)
alter table public.courses enable row level security;
alter table public.packages enable row level security;
alter table public.teachers enable row level security;
alter table public.public_site_settings enable row level security;

drop policy if exists "Public read published courses" on public.courses;
create policy "Public read published courses"
  on public.courses for select
  using (is_published = true);

drop policy if exists "Public read published packages" on public.packages;
create policy "Public read published packages"
  on public.packages for select
  using (is_published = true);

drop policy if exists "Public read teachers" on public.teachers;
create policy "Public read teachers"
  on public.teachers for select
  using (true);

drop policy if exists "Public read site settings" on public.public_site_settings;
create policy "Public read site settings"
  on public.public_site_settings for select
  using (key = 'site_settings');

-- 6. Public Media Storage Bucket (`tazdeed-media`) & Object RLS
-- Public images/assets live as master copies in Google Drive (`Tazdeed Academy/Public_Media`)
-- and mirror here for ultra-fast global CDN loading on `tazdeed.com`.
-- Private files (homework, reports, backups) stay 100% in Google Drive and NEVER touch Supabase.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'tazdeed-media',
  'tazdeed-media',
  true,
  10485760,
  array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'application/pdf']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public read tazdeed-media" on storage.objects;
create policy "Public read tazdeed-media"
  on storage.objects for select
  using (bucket_id = 'tazdeed-media');

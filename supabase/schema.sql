-- =============================================================================
-- Tazdeed — One-Click Supabase PostgreSQL Schema (Empty Tables + RLS)
-- Schema Version: 1.3.0
-- Single Source of Truth: /supabase/schema.sql
--
-- Features:
--   1. 100% Idempotent (safe to re-run anytime on future schema updates)
--   2. Empty tables only (NO demo/seed rows inserted)
--   3. Automatic `updated_at` UTC trigger on every table for Smart Two-Way Sync
--   4. Strict Row-Level Security (RLS) protecting private academy, auth & billing data
-- =============================================================================

-- 1. Automatic `updated_at` trigger helper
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

-- 2. Core Academy Catalog Tables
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

-- 3. People & Family Relationship Tables
create table if not exists public.students (
  id text primary key,
  full_name text not null,
  email text not null,
  whatsapp text,
  age integer not null default 10,
  timezone text not null default 'UTC',
  preferred_language text not null default 'en',
  course_id text references public.courses(id) on delete set null,
  teacher_id text references public.teachers(id) on delete set null,
  package_id text references public.packages(id) on delete set null,
  monthly_fee_usd numeric(10,2) not null default 0,
  status text not null default 'trial',
  quran_progress jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.guardians (
  id text primary key,
  full_name text not null,
  email text unique not null,
  whatsapp text,
  timezone text not null default 'UTC',
  preferred_language text not null default 'en',
  billing_email text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.guardian_student_links (
  id text primary key,
  guardian_id text not null references public.guardians(id) on delete cascade,
  student_id text not null references public.students(id) on delete cascade,
  relationship text not null default 'parent',
  linked_by text not null default 'admin',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (guardian_id, student_id)
);

-- 4. Onboarding, LMS Classes, Homework, Reports & Billing Tables
create table if not exists public.onboarding_requests (
  id text primary key,
  flow_type text not null,
  course_id text references public.courses(id) on delete set null,
  package_id text references public.packages(id) on delete set null,
  applicant_role text not null default 'student',
  student_name text not null,
  student_age integer not null default 10,
  guardian_name text,
  email text not null,
  whatsapp text not null,
  timezone text not null default 'UTC',
  preferred_language text not null default 'en',
  requested_slot_utc timestamptz,
  assessment_answers jsonb,
  notes text,
  status text not null default 'new',
  google_event_id text,
  meet_link text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.class_sessions (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  teacher_id text not null references public.teachers(id) on delete restrict,
  course_id text not null references public.courses(id) on delete restrict,
  scheduled_start_utc timestamptz not null,
  duration_mins integer not null default 45,
  status text not null default 'scheduled',
  google_event_id text,
  meet_link text,
  surah_ayah_covered text,
  sabak_note text,
  tajweed_score integer,
  fluency_score integer,
  adab_score integer,
  teacher_summary text,
  updated_at timestamptz not null default now()
);

create table if not exists public.homework_tasks (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  teacher_id text not null references public.teachers(id) on delete restrict,
  session_id text references public.class_sessions(id) on delete set null,
  title text not null,
  instructions text not null,
  due_date date not null,
  resource_drive_url text,
  student_submission_note text,
  student_recording_url text,
  status text not null default 'assigned',
  teacher_feedback text,
  updated_at timestamptz not null default now()
);

create table if not exists public.progress_reports (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  teacher_id text not null references public.teachers(id) on delete restrict,
  month_key text not null,
  attendance_rate integer not null default 100,
  sessions_completed integer not null default 0,
  quran_milestone text not null default '',
  tajweed_rating integer not null default 4,
  memorization_rating integer not null default 4,
  character_reflection text not null default '',
  drive_backup_url text,
  published_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payments (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  guardian_id text references public.guardians(id) on delete set null,
  package_id text references public.packages(id) on delete set null,
  month_key text not null,
  amount_usd numeric(10,2) not null default 0,
  status text not null default 'due',
  stripe_payment_link text,
  paid_at timestamptz,
  updated_at timestamptz not null default now()
);

-- 5. Sync Audit & Server-Only Settings Tables
create table if not exists public.sync_logs (
  id text primary key,
  direction text not null,
  summary text not null,
  records_affected integer not null default 0,
  status text not null default 'success',
  spreadsheet_id text,
  timestamp timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Strictly server-only (NEVER exported to Google Sheets or Drive backups)
create table if not exists public.app_settings (
  key text primary key,
  value_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Strictly server-only hashed portal passwords (NEVER exported to Sheets/Drive)
create table if not exists public.user_credentials (
  id text primary key,
  role text not null check (role in ('student', 'guardian', 'teacher')),
  actor_id text not null,
  email text not null,
  password_salt text not null,
  password_hash text not null,
  must_change_password boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (role, actor_id)
);

-- 6. Idempotent Migration Guards (safe when upgrading from v1.0 / v1.1 -> v1.3)
alter table public.guardian_student_links add column if not exists updated_at timestamptz not null default now();
alter table public.progress_reports add column if not exists updated_at timestamptz not null default now();
alter table public.sync_logs add column if not exists updated_at timestamptz not null default now();

-- 7. Performance Indexes
create index if not exists idx_courses_sort_order on public.courses (sort_order);
create index if not exists idx_students_teacher_id on public.students (teacher_id);
create index if not exists idx_students_status on public.students (status);
create index if not exists idx_links_guardian_id on public.guardian_student_links (guardian_id);
create index if not exists idx_links_student_id on public.guardian_student_links (student_id);
create index if not exists idx_onboarding_status_created on public.onboarding_requests (status, created_at desc);
create index if not exists idx_sessions_student_start on public.class_sessions (student_id, scheduled_start_utc);
create index if not exists idx_sessions_teacher_start on public.class_sessions (teacher_id, scheduled_start_utc);
create index if not exists idx_homework_student_status on public.homework_tasks (student_id, status);
create index if not exists idx_reports_student_month on public.progress_reports (student_id, month_key);
create index if not exists idx_payments_month_status on public.payments (month_key, status);
create index if not exists idx_sync_logs_timestamp on public.sync_logs (timestamp desc);
create index if not exists idx_user_credentials_role_email on public.user_credentials (role, email);

-- 8. Attach `updated_at` Triggers to All Tables (Idempotent)
drop trigger if exists trg_courses_updated_at on public.courses;
create trigger trg_courses_updated_at before insert or update on public.courses
  for each row execute function public.tazdeed_set_updated_at();

drop trigger if exists trg_packages_updated_at on public.packages;
create trigger trg_packages_updated_at before insert or update on public.packages
  for each row execute function public.tazdeed_set_updated_at();

drop trigger if exists trg_teachers_updated_at on public.teachers;
create trigger trg_teachers_updated_at before insert or update on public.teachers
  for each row execute function public.tazdeed_set_updated_at();

drop trigger if exists trg_students_updated_at on public.students;
create trigger trg_students_updated_at before insert or update on public.students
  for each row execute function public.tazdeed_set_updated_at();

drop trigger if exists trg_guardians_updated_at on public.guardians;
create trigger trg_guardians_updated_at before insert or update on public.guardians
  for each row execute function public.tazdeed_set_updated_at();

drop trigger if exists trg_links_updated_at on public.guardian_student_links;
create trigger trg_links_updated_at before insert or update on public.guardian_student_links
  for each row execute function public.tazdeed_set_updated_at();

drop trigger if exists trg_onboarding_updated_at on public.onboarding_requests;
create trigger trg_onboarding_updated_at before insert or update on public.onboarding_requests
  for each row execute function public.tazdeed_set_updated_at();

drop trigger if exists trg_sessions_updated_at on public.class_sessions;
create trigger trg_sessions_updated_at before insert or update on public.class_sessions
  for each row execute function public.tazdeed_set_updated_at();

drop trigger if exists trg_homework_updated_at on public.homework_tasks;
create trigger trg_homework_updated_at before insert or update on public.homework_tasks
  for each row execute function public.tazdeed_set_updated_at();

drop trigger if exists trg_reports_updated_at on public.progress_reports;
create trigger trg_reports_updated_at before insert or update on public.progress_reports
  for each row execute function public.tazdeed_set_updated_at();

drop trigger if exists trg_payments_updated_at on public.payments;
create trigger trg_payments_updated_at before insert or update on public.payments
  for each row execute function public.tazdeed_set_updated_at();

drop trigger if exists trg_sync_logs_updated_at on public.sync_logs;
create trigger trg_sync_logs_updated_at before insert or update on public.sync_logs
  for each row execute function public.tazdeed_set_updated_at();

drop trigger if exists trg_app_settings_updated_at on public.app_settings;
create trigger trg_app_settings_updated_at before insert or update on public.app_settings
  for each row execute function public.tazdeed_set_updated_at();

drop trigger if exists trg_user_credentials_updated_at on public.user_credentials;
create trigger trg_user_credentials_updated_at before insert or update on public.user_credentials
  for each row execute function public.tazdeed_set_updated_at();

-- 9. Row-Level Security (RLS)
-- Only published catalog items are publicly readable; all private LMS, billing,
-- family, user_credentials, and app_settings tables are accessible strictly via server `service_role`.
alter table public.courses enable row level security;
alter table public.packages enable row level security;
alter table public.teachers enable row level security;
alter table public.students enable row level security;
alter table public.guardians enable row level security;
alter table public.guardian_student_links enable row level security;
alter table public.onboarding_requests enable row level security;
alter table public.class_sessions enable row level security;
alter table public.homework_tasks enable row level security;
alter table public.progress_reports enable row level security;
alter table public.payments enable row level security;
alter table public.sync_logs enable row level security;
alter table public.app_settings enable row level security;
alter table public.user_credentials enable row level security;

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

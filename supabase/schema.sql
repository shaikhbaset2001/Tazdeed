-- Tazdeed.com Dual-Database Supabase Schema (PostgreSQL + RLS)
-- Every table includes `id` and `updated_at` for conflict-safe Two-Way Sync with Google Sheets.

create table if not exists public.courses (
  id text primary key,
  slug text unique not null,
  sort_order integer not null default 0,
  image_url text,
  focus_areas jsonb not null default '[]'::jsonb,
  onboarding_flow text not null default 'trial_then_subscribe',
  flow_config jsonb not null default '{}'::jsonb,
  is_published boolean not null default true,
  translations jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.packages (
  id text primary key,
  slug text unique not null,
  monthly_fee_usd numeric(10,2) not null,
  sessions_per_week integer not null,
  minutes_per_session integer not null,
  featured boolean not null default false,
  onboarding_flow text not null default 'trial_then_subscribe',
  flow_config jsonb not null default '{}'::jsonb,
  is_published boolean not null default true,
  translations jsonb not null,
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
  translations jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.students (
  id text primary key,
  full_name text not null,
  email text not null,
  whatsapp text,
  age integer not null,
  timezone text not null default 'UTC',
  preferred_language text not null default 'en',
  course_id text references public.courses(id),
  teacher_id text references public.teachers(id),
  package_id text references public.packages(id),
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
  unique (guardian_id, student_id)
);

create table if not exists public.onboarding_requests (
  id text primary key,
  flow_type text not null,
  course_id text references public.courses(id),
  package_id text references public.packages(id),
  applicant_role text not null,
  student_name text not null,
  student_age integer not null,
  guardian_name text,
  email text not null,
  whatsapp text not null,
  timezone text not null,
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
  teacher_id text not null references public.teachers(id),
  course_id text not null references public.courses(id),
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
  teacher_id text not null references public.teachers(id),
  session_id text references public.class_sessions(id),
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
  teacher_id text not null references public.teachers(id),
  month_key text not null,
  attendance_rate integer not null,
  sessions_completed integer not null,
  quran_milestone text not null,
  tajweed_rating integer not null,
  memorization_rating integer not null,
  character_reflection text not null,
  drive_backup_url text,
  published_at timestamptz not null default now()
);

create table if not exists public.payments (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  guardian_id text references public.guardians(id),
  package_id text references public.packages(id),
  month_key text not null,
  amount_usd numeric(10,2) not null,
  status text not null default 'due',
  stripe_payment_link text,
  paid_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.sync_logs (
  id text primary key,
  direction text not null,
  summary text not null,
  records_affected integer not null default 0,
  status text not null default 'success',
  spreadsheet_id text,
  timestamp timestamptz not null default now()
);

create table if not exists public.app_settings (
  key text primary key,
  value_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Enable Row-Level Security (public read only for published courses/packages/teachers)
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

drop policy if exists "Public read published courses" on public.courses;
create policy "Public read published courses" on public.courses for select using (is_published = true);

drop policy if exists "Public read published packages" on public.packages;
create policy "Public read published packages" on public.packages for select using (is_published = true);

drop policy if exists "Public read teachers" on public.teachers;
create policy "Public read teachers" on public.teachers for select using (true);


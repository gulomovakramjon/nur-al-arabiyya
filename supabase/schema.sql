-- =====================================================================
-- Nur al-Arabiyya — Supabase Schema (with Admin Panel & Activity Logs)
-- Supports: Admins, Teachers, Students, Live Presence, Activity Logs,
-- Classrooms, Progress Sync, Stickers, Assignments, and Quiz Results.
-- =====================================================================

-- 1. Profiles (linked to auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text,
  role text not null check (role in ('student', 'teacher', 'admin')) default 'student',
  telegram_username text,
  is_online boolean not null default false,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Activity Logs (sign-in, sign-out, lessons, quizzes, admin actions)
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  user_name text,
  event_type text not null, -- 'login', 'logout', 'lesson', 'quiz', 'role_change', 'user_add', 'user_delete'
  details text,
  created_at timestamptz not null default now()
);

-- 3. Classrooms / Groups (managed by a teacher or admin)
create table if not exists public.classrooms (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  invite_code text unique not null,
  description text,
  created_at timestamptz not null default now()
);

-- 4. Classroom Enrollments
create table if not exists public.enrollments (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references public.classrooms(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  unique(classroom_id, student_id)
);

-- 5. Student Progress (synced from client)
create table if not exists public.student_progress (
  student_id uuid primary key references public.profiles(id) on delete cascade,
  seen_letters integer[] not null default '{}',
  learned_rules integer[] not null default '{}',
  completed_kalimahs integer[] not null default '{}',
  unlocked_stickers text[] not null default '{}',
  total_correct integer not null default 0,
  best_streak integer not null default 0,
  updated_at timestamptz not null default now()
);

-- 6. Quiz / Game Attempts
create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  game_type text not null,
  is_correct boolean not null,
  streak integer not null default 0,
  created_at timestamptz not null default now()
);

-- 7. Homework / Assignments
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references public.classrooms(id) on delete cascade,
  title text not null,
  lesson_range text,
  notes text,
  due_date date,
  created_at timestamptz not null default now()
);

-- =====================================================================
-- Row Level Security (RLS)
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.activity_logs enable row level security;
alter table public.classrooms enable row level security;
alter table public.enrollments enable row level security;
alter table public.student_progress enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.assignments enable row level security;

-- Helper check for admin role
create or replace function public.is_admin()
returns boolean language sql security definer as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin'
  );
$$;

-- Profiles
create policy "Users view own profile or admin views all" on public.profiles
  for select using (auth.uid() = id or public.is_admin());
create policy "Users update own profile or admin updates all" on public.profiles
  for update using (auth.uid() = id or public.is_admin());
create policy "Users insert own profile or admin inserts" on public.profiles
  for insert with check (auth.uid() = id or public.is_admin());
create policy "Admins can delete profiles" on public.profiles
  for delete using (public.is_admin());

-- Activity Logs
create policy "Users insert own logs" on public.activity_logs
  for insert with check (auth.uid() = user_id or public.is_admin());
create policy "Admins view all logs" on public.activity_logs
  for select using (public.is_admin() or auth.uid() = user_id);

-- Classrooms
create policy "Teachers and admins manage classrooms" on public.classrooms
  for all using (auth.uid() = teacher_id or public.is_admin());
create policy "Students view enrolled classrooms" on public.classrooms
  for select using (
    exists (
      select 1 from public.enrollments e
      where e.classroom_id = classrooms.id and e.student_id = auth.uid()
    )
  );

-- Enrollments
create policy "Students manage own enrollment" on public.enrollments
  for all using (auth.uid() = student_id or public.is_admin());
create policy "Teachers view classroom enrollments" on public.enrollments
  for select using (
    exists (
      select 1 from public.classrooms c
      where c.id = enrollments.classroom_id and c.teacher_id = auth.uid()
    )
  );

-- Student progress
create policy "Students manage own progress" on public.student_progress
  for all using (auth.uid() = student_id or public.is_admin());
create policy "Teachers view enrolled student progress" on public.student_progress
  for select using (
    exists (
      select 1 from public.enrollments e
      join public.classrooms c on c.id = e.classroom_id
      where e.student_id = student_progress.student_id and c.teacher_id = auth.uid()
    )
  );

-- Quiz attempts
create policy "Students manage own attempts" on public.quiz_attempts
  for all using (auth.uid() = student_id or public.is_admin());
create policy "Teachers view enrolled attempts" on public.quiz_attempts
  for select using (
    exists (
      select 1 from public.enrollments e
      join public.classrooms c on c.id = e.classroom_id
      where e.student_id = quiz_attempts.student_id and c.teacher_id = auth.uid()
    )
  );

-- Assignments
create policy "Teachers and admins manage assignments" on public.assignments
  for all using (
    public.is_admin() or exists (
      select 1 from public.classrooms c
      where c.id = assignments.classroom_id and c.teacher_id = auth.uid()
    )
  );
create policy "Students view classroom assignments" on public.assignments
  for select using (
    exists (
      select 1 from public.enrollments e
      where e.classroom_id = assignments.classroom_id and e.student_id = auth.uid()
    )
  );

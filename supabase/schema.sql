-- =====================================================================
-- Arab Tili & Tajwid Learning Platform — Supabase Schema
-- Supports: Teachers, Students, Classrooms, Progress Sync, Stickers,
-- Assignments, and Quiz Results.
-- =====================================================================

-- 1. Profiles (linked to auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null check (role in ('student', 'teacher')) default 'student',
  telegram_username text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Classrooms / Groups (managed by a teacher)
create table if not exists public.classrooms (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  invite_code text unique not null,
  description text,
  created_at timestamptz not null default now()
);

-- 3. Classroom Enrollments
create table if not exists public.enrollments (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references public.classrooms(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  unique(classroom_id, student_id)
);

-- 4. Student Progress (synced from client)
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

-- 5. Quiz / Game Attempts (for teacher analytics)
create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  game_type text not null,
  is_correct boolean not null,
  streak integer not null default 0,
  created_at timestamptz not null default now()
);

-- 6. Homework / Assignments (teacher -> classroom)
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
alter table public.classrooms enable row level security;
alter table public.enrollments enable row level security;
alter table public.student_progress enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.assignments enable row level security;

-- Profiles: users read/update own profile; teachers can view enrolled students
create policy "Users can view own profile" on public.profiles
  for select using (auth.uid() = id);
create policy "Users can update own profile" on public.profiles
  for update using (auth.uid() = id);
create policy "Users can insert own profile" on public.profiles
  for insert with check (auth.uid() = id);

-- Classrooms: teachers manage their own; students view joined ones
create policy "Teachers manage own classrooms" on public.classrooms
  for all using (auth.uid() = teacher_id);
create policy "Students view classrooms by invite or enrollment" on public.classrooms
  for select using (
    exists (
      select 1 from public.enrollments e
      where e.classroom_id = classrooms.id and e.student_id = auth.uid()
    )
  );

-- Enrollments
create policy "Students manage own enrollment" on public.enrollments
  for all using (auth.uid() = student_id);
create policy "Teachers view classroom enrollments" on public.enrollments
  for select using (
    exists (
      select 1 from public.classrooms c
      where c.id = enrollments.classroom_id and c.teacher_id = auth.uid()
    )
  );

-- Student progress: students manage own; teachers view enrolled students' progress
create policy "Students manage own progress" on public.student_progress
  for all using (auth.uid() = student_id);
create policy "Teachers view enrolled student progress" on public.student_progress
  for select using (
    exists (
      select 1 from public.enrollments e
      join public.classrooms c on c.id = e.classroom_id
      where e.student_id = student_progress.student_id
        and c.teacher_id = auth.uid()
    )
  );

-- Quiz attempts
create policy "Students insert/view own attempts" on public.quiz_attempts
  for all using (auth.uid() = student_id);
create policy "Teachers view enrolled student attempts" on public.quiz_attempts
  for select using (
    exists (
      select 1 from public.enrollments e
      join public.classrooms c on c.id = e.classroom_id
      where e.student_id = quiz_attempts.student_id
        and c.teacher_id = auth.uid()
    )
  );

-- Assignments
create policy "Teachers manage classroom assignments" on public.assignments
  for all using (
    exists (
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

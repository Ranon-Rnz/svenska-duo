-- SvenskaDuo 0.4.8: in-app feedback.
-- Run once in Supabase Dashboard -> SQL Editor. Safe to run again.
--
-- Clients can only add rows. Nobody can read, change or delete them through the
-- public API; read them in Dashboard -> Table Editor -> feedback.

create table if not exists public.feedback (
  id uuid primary key,
  user_id uuid references auth.users (id) on delete set null,
  category text not null check (category in ('swedish_error', 'bug', 'suggestion')),
  message text not null check (char_length(btrim(message)) between 3 and 2000),
  locale text not null check (locale in ('en', 'ru')),
  app_version text not null check (char_length(app_version) between 1 and 32),
  screen text not null check (char_length(screen) between 1 and 40),
  section_id text check (char_length(section_id) <= 40),
  unit_id text check (char_length(unit_id) <= 60),
  node_id text check (char_length(node_id) <= 80),
  lexeme_id text check (char_length(lexeme_id) <= 80),
  task_text text check (char_length(task_text) <= 500),
  client_created_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists feedback_created_at_idx on public.feedback (created_at desc);

alter table public.feedback enable row level security;

-- Supabase grants every privilege on new tables to these roles by default.
revoke all on table public.feedback from anon, authenticated;

-- created_at is left out on purpose: only the server sets it.
grant insert (
  id, user_id, category, message, locale, app_version, screen,
  section_id, unit_id, node_id, lexeme_id, task_text, client_created_at
) on table public.feedback to anon, authenticated;

drop policy if exists "Anyone can send feedback" on public.feedback;
create policy "Anyone can send feedback"
  on public.feedback
  for insert
  to anon, authenticated
  with check (user_id is null or user_id = (select auth.uid()));

-- No SELECT, UPDATE or DELETE policies: with RLS enabled these stay forbidden.

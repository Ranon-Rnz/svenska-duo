-- SvenskaDuo Cloud Progress Sync Schema (Supabase Postgres)
-- Run this SQL once in Supabase Dashboard -> SQL Editor.

create table if not exists public.user_sync_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  snapshot jsonb not null,
  client_exported_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.set_user_sync_state_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_user_sync_state_updated_at on public.user_sync_state;
create trigger trg_user_sync_state_updated_at
  before update on public.user_sync_state
  for each row
  execute function public.set_user_sync_state_updated_at();

alter table public.user_sync_state enable row level security;

drop policy if exists "Users can read own sync state" on public.user_sync_state;
create policy "Users can read own sync state"
  on public.user_sync_state
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own sync state" on public.user_sync_state;
create policy "Users can insert own sync state"
  on public.user_sync_state
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own sync state" on public.user_sync_state;
create policy "Users can update own sync state"
  on public.user_sync_state
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own sync state" on public.user_sync_state;
create policy "Users can delete own sync state"
  on public.user_sync_state
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

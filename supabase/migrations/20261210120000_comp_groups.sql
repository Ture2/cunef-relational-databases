-- Query for a Million: groups of students, each open or closed (docs/game-quiz.md §17).
-- The teacher creates groups (a year, a class), puts students in them after they sign up, and closes the
-- competition per group, now or at a time set in advance. A student of a closed group can still sign in and see
-- their own attempts, but cannot start, continue or answer an attempt. A student in no group plays as before.
-- Teachers are never closed out. Everything goes through the Edge Function `comp` (service role): RLS denies the
-- API roles the new table, and a student still updates only their own name (the grant on profiles is unchanged).

/* 1. The groups. closes_at: null = open; a time = closed from that moment on (a past time = closed now). */
create table public.comp_groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  closes_at   timestamptz,
  created_at  timestamptz not null default now()
);
create unique index comp_groups_name on public.comp_groups (lower(btrim(name)));
alter table public.comp_groups enable row level security;
revoke all on table public.comp_groups from anon, authenticated;

/* 2. A student's group (at most one). Deleting a group leaves its students in no group. */
alter table public.profiles add column group_id uuid references public.comp_groups (id) on delete set null;
create index profiles_group on public.profiles (group_id);

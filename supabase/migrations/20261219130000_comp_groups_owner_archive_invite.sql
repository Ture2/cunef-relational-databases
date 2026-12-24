-- Query for a Million: group owners, archive and invitations (docs/game-quiz.md §19).
-- 1. A group belongs to the teacher who creates it (owner_id). A teacher sees and manages only their own groups (and
--    the groups with no owner, see the backfill), the students of those groups and the students in no group.
-- 2. A group can be archived: closed whatever closes_at says, hidden from the main list, kept with its data; restoring
--    it puts it back with its closes_at as it was. An archived group takes no new members.
-- 3. Every group has an invite code (8 unambiguous characters, unique) that a student types or opens as a link
--    (#/game/unirse/<code>) to join the group, through comp_join below. The teacher can turn invitations off and on,
--    or replace the code (the old one stops working).
-- Everything still goes through the Edge Function `comp` (service role): RLS denies the API roles the groups, and a
-- student still updates only their own name.

/* ---- Invite codes: 8 characters from an alphabet without look-alikes (no 0 O 1 I L) ----------------------------- */
-- The bytes come from gen_random_uuid() (cryptographically random, built in since Postgres 13): no extension needed.
create function public.comp_invite_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_abc   constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes bytea := decode(replace(gen_random_uuid()::text, '-', ''), 'hex') || decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  v_out   text := '';
  i       int := 0;
  b       int;
begin
  -- Rejection sampling (bytes 248–255 are skipped), so every character is equally likely.
  while char_length(v_out) < 8 and i < 32 loop
    b := get_byte(v_bytes, i);
    if b < 248 then v_out := v_out || substr(v_abc, (b % 31) + 1, 1); end if;
    i := i + 1;
  end loop;
  return v_out;
end $$;
revoke execute on function public.comp_invite_code() from public, anon, authenticated;
grant execute on function public.comp_invite_code() to service_role;

/* ---- The groups: owner, archive, invitation -------------------------------------------------------------------- */
alter table public.comp_groups
  add column owner_id     uuid references public.profiles (user_id) on delete set null,
  add column archived_at  timestamptz,
  add column invite_code  text not null default public.comp_invite_code() check (invite_code ~ '^[A-HJKMNP-Z2-9]{8}$'),
  add column invite_on    boolean not null default true;
create unique index comp_groups_invite_code on public.comp_groups (invite_code);
create index comp_groups_owner on public.comp_groups (owner_id);

-- A name is unique per owner (case-insensitive), no longer across every teacher: two teachers may both have
-- "Group A", and creating a group never reveals another teacher's group names.
drop index public.comp_groups_name;
create unique index comp_groups_name on public.comp_groups (coalesce(owner_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(btrim(name)));

-- Backfill: the groups made before owners existed go to the only teacher, when there is exactly one. Otherwise they
-- stay with no owner, and every teacher sees and manages them (docs/game-quiz.md §19.1).
update public.comp_groups g set owner_id = t.user_id
  from (select user_id from public.profiles where role = 'teacher') t
 where g.owner_id is null and (select count(*) from public.profiles where role = 'teacher') = 1;

/* ---- Joining with a code (the student op `join`) --------------------------------------------------------------- */
-- The tries of the last window, per student (the rate limit of comp_join). Students cannot write them: their only
-- update grant on profiles is the name.
alter table public.profiles
  add column join_tries      int not null default 0,
  add column join_window_at  timestamptz;

-- Atomic: counts the try (p_max per p_window_s seconds), finds the group by its code, checks it and moves the
-- student in. Returns { group:{ id, name, closes_at, archived:false }, owner, already } or { error } with error one of
-- limit | teacher | unknown | off | other-group. Never names a group the code does not open.
create function public.comp_join(p_user uuid, p_code text, p_max int, p_window_s int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_p      public.profiles%rowtype;
  v_g      public.comp_groups%rowtype;
  v_code   text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_owner  text;
begin
  select * into v_p from public.profiles where user_id = p_user for update;
  if not found then return jsonb_build_object('error', 'unknown'); end if;
  -- The rate limit: the try counts whatever its result (it is committed with the answer).
  if v_p.join_window_at is null or v_p.join_window_at <= now() - make_interval(secs => p_window_s) then
    update public.profiles set join_window_at = now(), join_tries = 1 where user_id = p_user;
  elsif v_p.join_tries >= p_max then
    return jsonb_build_object('error', 'limit');
  else
    update public.profiles set join_tries = join_tries + 1 where user_id = p_user;
  end if;
  if v_p.role = 'teacher' then return jsonb_build_object('error', 'teacher'); end if;
  if v_code !~ '^[A-HJKMNP-Z2-9]{8}$' then return jsonb_build_object('error', 'unknown'); end if;
  select * into v_g from public.comp_groups where invite_code = v_code;
  if not found then return jsonb_build_object('error', 'unknown'); end if;
  if v_g.archived_at is not null or not v_g.invite_on then return jsonb_build_object('error', 'off'); end if;
  select coalesce(nullif(btrim(name), ''), email) into v_owner from public.profiles where user_id = v_g.owner_id;
  if v_p.group_id is not distinct from v_g.id then
    return jsonb_build_object('already', true, 'owner', v_owner,
      'group', jsonb_build_object('id', v_g.id, 'name', v_g.name, 'closes_at', v_g.closes_at));
  end if;
  -- Already in another group: refused (a student cannot leave a closed group by joining an open one).
  if v_p.group_id is not null and exists (select 1 from public.comp_groups where id = v_p.group_id) then
    return jsonb_build_object('error', 'other-group');
  end if;
  update public.profiles set group_id = v_g.id where user_id = p_user;
  return jsonb_build_object('already', false, 'owner', v_owner,
    'group', jsonb_build_object('id', v_g.id, 'name', v_g.name, 'closes_at', v_g.closes_at));
end $$;
revoke execute on function public.comp_join(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.comp_join(uuid, text, int, int) to service_role;

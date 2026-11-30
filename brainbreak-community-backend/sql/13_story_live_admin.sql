-- ============================================================================
-- STORY MODE LIVE LEVELS + SLIDER MESSAGES + ADMIN MODERATION (migration 13)
-- Run AFTER files 1-12. Additive and safe to re-run.
-- Everything here is reachable ONLY through the Vercel backend (service role);
-- RLS is enabled with no policies, so the game's public anon key can't touch it.
-- ============================================================================

-- ---- 1. Story levels delivered over the air (floors AFTER the ones in the app) ----
create table if not exists public.story_levels (
  floor       integer not null check (floor between 1 and 500),
  level_data  jsonb   not null,
  version     integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint story_levels_pkey primary key (floor)
);
alter table public.story_levels enable row level security;

-- ---- 2. Messages shown as extra slides in the Community World slider ----
create table if not exists public.announcements (
  id         uuid primary key default gen_random_uuid(),
  kicker     text not null default 'ANNOUNCEMENT',
  title      text not null,
  body       text not null default '',
  color      text not null default '#36D9FF',
  active     boolean not null default true,
  starts_at  timestamptz,
  ends_at    timestamptz,
  sort       integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint announcements_len check (char_length(title) between 1 and 60 and char_length(body) <= 160 and char_length(kicker) <= 30),
  constraint announcements_color check (color ~ '^#[0-9A-Fa-f]{6}$')
);
alter table public.announcements enable row level security;

-- ---- 3. Creator bans + record of what moderation took down ----
create table if not exists public.creator_bans (
  user_id   uuid primary key,
  reason    text,
  banned_at timestamptz not null default now(),
  banned_by uuid
);
alter table public.creator_bans enable row level security;

create table if not exists public.moderation_removed (
  level_id   uuid primary key,
  creator_id uuid,
  source     text not null default 'manual',   -- manual | ban
  reason     text,
  removed_at timestamptz not null default now()
);
alter table public.moderation_removed enable row level security;

-- ---- 4. Login throttle for the developer page ----
create table if not exists public.auth_throttle (
  key          text primary key,
  fails        integer not null default 0,
  locked_until timestamptz,
  updated_at   timestamptz not null default now()
);
alter table public.auth_throttle enable row level security;

-- ---- 5. A banned creator can never (re)publish — enforced in the database itself ----
create or replace function public.levels_block_banned()
returns trigger language plpgsql as $$
begin
  if new.status::text = 'published'
     and (tg_op = 'INSERT' or old.status::text is distinct from 'published')
     and exists (select 1 from public.creator_bans b where b.user_id = new.creator_id) then
    raise exception 'creator account restricted';
  end if;
  return new;
end $$;
drop trigger if exists levels_block_banned_trg on public.levels;
create trigger levels_block_banned_trg before insert or update on public.levels
  for each row execute function public.levels_block_banned();

-- ---- 6. Banned creators disappear from leaderboards and creator search ----
create or replace view public.creator_leaderboard_live as
select
  s.creator_id, s.username, s.display_name, s.avatar_url, s.creator_since,
  s.total_published, s.total_plays, s.total_likes, s.total_favorites,
  s.levels_over_1k_plays, s.levels_over_10k_plays, s.levels_over_100k_plays,
  (s.levels_over_1k_plays + s.levels_over_10k_plays + s.levels_over_100k_plays) as popular_level_score,
  s.last_published_at, s.first_published_at
from public.creator_stats s
where (s.total_published > 0
       or (s.display_name is not null
           and btrim(s.display_name) <> ''
           and s.display_name is distinct from s.username))
  and not exists (select 1 from public.creator_bans b where b.user_id = s.creator_id);

-- ---- 7. Moderation functions (service role only) ----
create or replace function public.admin_remove_level(p_level_id uuid, p_reason text default null, p_source text default 'manual')
returns void language plpgsql security definer set search_path = public as $$
declare v_creator uuid;
begin
  perform set_config('app.bypass_level_guard', 'true', true);
  update public.levels set status = 'removed' where id = p_level_id returning creator_id into v_creator;
  if not found then raise exception 'level not found'; end if;
  insert into public.moderation_removed(level_id, creator_id, source, reason)
    values (p_level_id, v_creator, coalesce(p_source, 'manual'), left(p_reason, 200))
    on conflict (level_id) do update set source = excluded.source, reason = excluded.reason, removed_at = now();
end $$;

create or replace function public.admin_restore_level(p_level_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.bypass_level_guard', 'true', true);
  update public.levels set status = 'published' where id = p_level_id and status::text = 'removed';
  if not found then raise exception 'level not found'; end if;
  delete from public.moderation_removed where level_id = p_level_id;
end $$;

create or replace function public.admin_ban_creator(p_creator uuid, p_reason text, p_admin uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_n integer := 0;
begin
  if exists (select 1 from public.profiles where id = p_creator and role = 'admin') then
    raise exception 'admin accounts cannot be banned';
  end if;
  insert into public.creator_bans(user_id, reason, banned_by) values (p_creator, left(p_reason, 200), p_admin)
    on conflict (user_id) do update set reason = excluded.reason, banned_by = excluded.banned_by, banned_at = now();
  for v_id in select id from public.levels where creator_id = p_creator and status::text = 'published' loop
    perform public.admin_remove_level(v_id, p_reason, 'ban');
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create or replace function public.admin_unban_creator(p_creator uuid, p_restore boolean default true)
returns integer language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_n integer := 0;
begin
  delete from public.creator_bans where user_id = p_creator;
  if p_restore then
    for v_id in select level_id from public.moderation_removed where creator_id = p_creator and source = 'ban' loop
      perform public.admin_restore_level(v_id);
      v_n := v_n + 1;
    end loop;
  end if;
  return v_n;
end $$;

-- ---- 8. Story functions (service role only; contiguity is enforced atomically) ----
create or replace function public.story_save(p_floor integer, p_data jsonb, p_base integer)
returns integer language plpgsql security definer set search_path = public as $$
declare v_max integer; v_ver integer;
begin
  perform pg_advisory_xact_lock(7001);
  select greatest(p_base, coalesce(max(floor), 0)) into v_max from public.story_levels;
  if p_floor <= p_base then raise exception 'floor % is built into the app (floors 1-% cannot be changed online)', p_floor, p_base; end if;
  if p_floor > v_max + 1 then raise exception 'next free floor is %', v_max + 1; end if;
  insert into public.story_levels(floor, level_data) values (p_floor, p_data)
    on conflict (floor) do update set level_data = excluded.level_data, version = public.story_levels.version + 1, updated_at = now()
    returning version into v_ver;
  return v_ver;
end $$;

create or replace function public.story_delete_shift(p_floor integer, p_base integer)
returns void language plpgsql security definer set search_path = public as $$
declare v_f integer;
begin
  perform pg_advisory_xact_lock(7001);
  if p_floor <= p_base then raise exception 'floor % is built into the app', p_floor; end if;
  delete from public.story_levels where floor = p_floor;
  if not found then raise exception 'floor not found'; end if;
  -- close the gap one floor at a time, lowest first, so a target number is always free
  for v_f in select floor from public.story_levels where floor > p_floor order by floor loop
    update public.story_levels set floor = v_f - 1, version = version + 1, updated_at = now() where floor = v_f;
  end loop;
end $$;

create or replace function public.story_swap(p_a integer, p_b integer, p_base integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(7001);
  if p_a <= p_base or p_b <= p_base then raise exception 'floor is built into the app'; end if;
  if (select count(*) from public.story_levels where floor in (p_a, p_b)) <> 2 then raise exception 'floor not found'; end if;
  update public.story_levels s set level_data = o.level_data, version = s.version + 1, updated_at = now()
    from public.story_levels o where (s.floor = p_a and o.floor = p_b) or (s.floor = p_b and o.floor = p_a);
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'admin_remove_level(uuid,text,text)','admin_restore_level(uuid)','admin_ban_creator(uuid,text,uuid)',
    'admin_unban_creator(uuid,boolean)','story_save(integer,jsonb,integer)','story_delete_shift(integer,integer)',
    'story_swap(integer,integer,integer)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- ============================================================================
-- COMMUNITY WORLD — FRIEND LEVEL CHALLENGES (ULTRA-LIGHT, ADDITIVE)
-- Run AFTER 1..8. Safe to re-run. Nothing existing is touched.
--
-- One table + three small SECURITY DEFINER functions. Identity always comes from auth.uid().
--   send_level_challenge(level, friend, preset)  -> a player sends a published level to a friend
--   get_my_challenges(mark_seen)                 -> incoming + sent (+ counters for the "new" dots)
--   complete_level_challenge(level, time_ms)     -> called when the player clears that level; flips THEIR pending
--                                                   challenges for it to 'cracked' (no-op when there are none)
-- No push infrastructure, no cron, no free text (preset messages live in the game => nothing to moderate).
-- The sender sees the result the next time the game checks (pull-based, one tiny query).
-- Housekeeping is opportunistic: every send deletes up to 50 rows older than 60 days.
--
-- TRUST NOTE: levels are simulated by the game, so the server cannot re-verify a clear. 'cracked' and time_ms are
-- reported by the challenged player's own client. That is fine for a friendly challenge (recognition only) —
-- do NOT attach anything with real value to a challenge result.
-- ============================================================================

create table if not exists public.level_challenges (
  id             uuid primary key default gen_random_uuid(),
  from_user      uuid not null references public.profiles(id) on delete cascade,
  to_user        uuid not null references public.profiles(id) on delete cascade,
  level_id       uuid not null references public.levels(id)   on delete cascade,
  preset         smallint not null default 0 check (preset between 0 and 5),
  status         text not null default 'pending' check (status in ('pending','cracked')),
  time_ms        integer check (time_ms is null or time_ms between 300 and 7200000),
  created_at     timestamptz not null default now(),
  cracked_at     timestamptz,
  seen_by_sender boolean not null default false,
  constraint level_challenges_not_self check (from_user <> to_user)
);

-- one open challenge per (sender, friend, level) — re-sending is idempotent
create unique index if not exists uq_level_challenges_pending on public.level_challenges (from_user, to_user, level_id) where status = 'pending';
create index if not exists idx_level_challenges_to    on public.level_challenges (to_user,   created_at desc);
create index if not exists idx_level_challenges_from  on public.level_challenges (from_user, created_at desc);
create index if not exists idx_level_challenges_open  on public.level_challenges (to_user, level_id) where status = 'pending';

-- RLS on with NO policies: the table is only reachable through the functions below.
alter table public.level_challenges enable row level security;

-- ---------------------------------------------------------------------------
create or replace function public.send_level_challenge(p_level_id uuid, p_to_user uuid, p_preset smallint default 0)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_creator uuid;
  v_id      uuid;
  v_recent  int;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if p_to_user is null or p_to_user = v_uid then raise exception 'cannot challenge yourself'; end if;
  if not exists (select 1 from public.profiles where id = p_to_user) then raise exception 'not found'; end if;

  select creator_id into v_creator from public.levels where id = p_level_id and status = 'published';
  if not found then raise exception 'not found'; end if;
  if v_creator = p_to_user then raise exception 'cannot challenge the creator of the level'; end if;

  -- opportunistic housekeeping (no cron needed)
  delete from public.level_challenges
   where id in (select id from public.level_challenges where created_at < now() - interval '60 days' limit 50);

  -- idempotent re-send
  select id into v_id from public.level_challenges
   where from_user = v_uid and to_user = p_to_user and level_id = p_level_id and status = 'pending';
  if v_id is not null then return json_build_object('id', v_id, 'duplicate', true); end if;

  select count(*) into v_recent from public.level_challenges where from_user = v_uid and created_at > now() - interval '24 hours';
  if v_recent >= 20 then raise exception 'rate limit'; end if;

  insert into public.level_challenges (from_user, to_user, level_id, preset)
  values (v_uid, p_to_user, p_level_id, greatest(0, least(coalesce(p_preset, 0), 5))) returning id into v_id;
  return json_build_object('id', v_id, 'duplicate', false);
exception when unique_violation then
  select id into v_id from public.level_challenges
   where from_user = v_uid and to_user = p_to_user and level_id = p_level_id and status = 'pending';
  return json_build_object('id', v_id, 'duplicate', true);
end;
$$;

-- ---------------------------------------------------------------------------
create or replace function public.get_my_challenges(p_mark_seen boolean default false)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_in  json;
  v_out json;
  v_pending int;
  v_unseen  int;
begin
  if v_uid is null then raise exception 'authentication required'; end if;

  select coalesce(json_agg(json_build_object(
           'id', c.id, 'levelId', c.level_id, 'levelName', l.title, 'levelLive', (l.status = 'published'),
           'preset', c.preset, 'status', c.status, 'timeMs', c.time_ms, 'createdAt', c.created_at,
           'from', json_build_object('id', p.id, 'displayName', coalesce(p.display_name, p.username))
         ) order by c.created_at desc), '[]'::json)
    into v_in
    from (select * from public.level_challenges where to_user = v_uid and created_at > now() - interval '30 days' order by created_at desc limit 30) c
    join public.levels   l on l.id = c.level_id
    join public.profiles p on p.id = c.from_user;

  select coalesce(json_agg(json_build_object(
           'id', c.id, 'levelId', c.level_id, 'levelName', l.title, 'levelLive', (l.status = 'published'),
           'preset', c.preset, 'status', c.status, 'timeMs', c.time_ms, 'createdAt', c.created_at, 'crackedAt', c.cracked_at,
           'isNew', (c.status = 'cracked' and not c.seen_by_sender),
           'to', json_build_object('id', p.id, 'displayName', coalesce(p.display_name, p.username))
         ) order by c.created_at desc), '[]'::json)
    into v_out
    from (select * from public.level_challenges where from_user = v_uid and created_at > now() - interval '30 days' order by created_at desc limit 30) c
    join public.levels   l on l.id = c.level_id
    join public.profiles p on p.id = c.to_user;

  select count(*) into v_pending from public.level_challenges where to_user = v_uid and status = 'pending' and created_at > now() - interval '30 days';
  select count(*) into v_unseen  from public.level_challenges where from_user = v_uid and status = 'cracked' and not seen_by_sender;

  if p_mark_seen then
    update public.level_challenges set seen_by_sender = true where from_user = v_uid and status = 'cracked' and not seen_by_sender;
  end if;

  return json_build_object('incoming', v_in, 'sent', v_out, 'pendingIncoming', v_pending, 'unseenCracked', v_unseen);
end;
$$;

-- ---------------------------------------------------------------------------
create or replace function public.complete_level_challenge(p_level_id uuid, p_time_ms integer default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_n     int;
  v_names json;
begin
  if v_uid is null then raise exception 'authentication required'; end if;

  with upd as (
    update public.level_challenges c
       set status = 'cracked',
           time_ms = case when p_time_ms between 300 and 7200000 then p_time_ms else null end,
           cracked_at = now()
     where c.to_user = v_uid and c.level_id = p_level_id and c.status = 'pending' and c.created_at > now() - interval '30 days'
    returning c.id, c.from_user
  )
  select count(*)::int, coalesce(json_agg(coalesce(p.display_name, p.username)), '[]'::json)
    into v_n, v_names
    from upd join public.profiles p on p.id = upd.from_user;

  return json_build_object('cracked', v_n, 'from', v_names);
end;
$$;

revoke all on function public.send_level_challenge(uuid, uuid, smallint)   from public, anon;
revoke all on function public.get_my_challenges(boolean)                   from public, anon;
revoke all on function public.complete_level_challenge(uuid, integer)      from public, anon;
grant execute on function public.send_level_challenge(uuid, uuid, smallint) to authenticated;
grant execute on function public.get_my_challenges(boolean)                 to authenticated;
grant execute on function public.complete_level_challenge(uuid, integer)    to authenticated;

-- ---------------------------------------------------------------------------
-- Recognition trophies for the feature (client-observed, same allow-list as migration 8)
-- ---------------------------------------------------------------------------
insert into public.player_achievement_defs (slug, category, rarity, sort_order) values
  ('challenge_sent',    'events', 'common',   500),
  ('challenge_cracked', 'events', 'uncommon', 510),
  ('challenge_master',  'events', 'rare',     520)
on conflict (slug) do update set category = excluded.category, rarity = excluded.rarity;

-- OPTIONAL SMOKE TEST (as an authenticated user, replace the uuids):
--   select public.send_level_challenge('<published level uuid>', '<friend profile uuid>', 1::smallint);   -- sending twice returns duplicate:true
--   select public.get_my_challenges();
--   select public.complete_level_challenge('<same level uuid>', 42100);  -- run AS THE FRIEND: cracked:1

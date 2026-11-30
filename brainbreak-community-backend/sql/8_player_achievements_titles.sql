-- ============================================================================
-- COMMUNITY WORLD — PLAYER ACHIEVEMENTS, TITLES & BADGE SHOWCASE (ADDITIVE MIGRATION)
-- Run AFTER 1..7. Safe to re-run. Nothing existing is dropped or renamed.
--
-- Two kinds of trophy, two trust levels (kept deliberately separate):
--   A) SERVER-VERIFIED creator trophies  -> existing creator_achievements / sync_creator_achievements()
--      (derived from creator_stats; the client can never claim them). This file adds two more slugs.
--   B) CLIENT-OBSERVED player trophies (Story/skill/persistence/participation) -> player_achievements.
--      The game simulates itself, so the server cannot re-verify a run. They are stored as recognition ONLY,
--      validated against a slug allow-list, de-duplicated by primary key, capped per request, and written
--      by a SECURITY DEFINER function that takes identity from auth.uid() (never from the request body).
-- Titles/showcase can only reference trophies the CALLER really owns (A or B).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. EXTEND the existing server-verified creator trophies (additive)
-- ---------------------------------------------------------------------------
insert into public.achievement_defs (slug, title, description, icon, sort_order) values
  ('architect_of_chaos', 'Architect of Chaos', 'Have 5 levels published at once.',  'architect_of_chaos', 115),
  ('creator_milestone',  'Creator Milestone',  'Have 10 levels published at once.', 'creator_milestone',  112)
on conflict (slug) do update set
  title = excluded.title, description = excluded.description, sort_order = excluded.sort_order;
-- NOTE: the existing rows keep their emoji in achievement_defs.icon. The game no longer displays that column
-- (it maps slug -> a custom vector icon), so no data change is needed there.

create or replace function public.sync_creator_achievements(p_creator_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s record;
  v_viral_level boolean;
  v_community_favorite_level boolean;
begin
  select * into s from public.creator_stats where creator_id = p_creator_id;
  if not found then return; end if;

  select exists(select 1 from public.levels where creator_id = p_creator_id and status = 'published' and play_count >= 10000) into v_viral_level;
  select exists(select 1 from public.levels where creator_id = p_creator_id and status = 'published' and like_count >= 1000) into v_community_favorite_level;

  insert into public.creator_achievements (creator_id, achievement_slug)
  select p_creator_id, slug from (values
    ('first_creation',    s.total_published >= 1),
    ('rising_creator',    s.total_plays >= 100),
    ('known_creator',     s.total_plays >= 1000),
    ('popular_creator',   s.total_plays >= 10000),
    ('legendary_creator', s.total_plays >= 100000),
    ('like_magnet',       s.total_likes >= 500),
    ('fan_favorite',      s.total_favorites >= 250),
    ('level_factory',     s.total_published >= 25),
    ('viral_level',       v_viral_level),
    ('community_favorite',v_community_favorite_level),
    ('veteran_creator',   s.creator_since <= now() - interval '6 months' and s.total_published >= 5),
    ('architect_of_chaos', s.total_published >= 5),
    ('creator_milestone', s.total_published >= 10)
  ) as candidate(slug, qualifies)
  where qualifies
  on conflict (creator_id, achievement_slug) do nothing;
end;
$$;

comment on function public.sync_creator_achievements is
  'Idempotent, additive-only. Safe to call from a trusted backend after any publish/like/favorite/play event, or on a schedule.';

-- creators who ALREADY qualify get the two new trophies now (idempotent; never removes anything)
do $$
declare r record;
begin
  for r in select creator_id from public.creator_stats where total_published >= 5 loop
    perform public.sync_creator_achievements(r.creator_id);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2. CLIENT-OBSERVED player trophies
-- ---------------------------------------------------------------------------
create table if not exists public.player_achievement_defs (
  slug       text primary key check (slug ~ '^[a-z0-9_]{2,40}$'),
  category   text not null,
  rarity     text not null check (rarity in ('common','uncommon','rare','epic','legendary','secret')),
  sort_order smallint not null default 0
);
comment on table public.player_achievement_defs is
  'Allow-list of client-observed trophy slugs. Intentionally NOT readable by anon/authenticated (secret trophy ids would spoil them); only the SECURITY DEFINER functions below read it.';

insert into public.player_achievement_defs (slug, category, rarity, sort_order) values
  ('first_clear', 'story', 'common', 10),
  ('floor_5', 'story', 'common', 20),
  ('floor_10', 'story', 'common', 30),
  ('floor_25', 'story', 'uncommon', 40),
  ('floor_50', 'story', 'uncommon', 50),
  ('floor_100', 'story', 'epic', 60),
  ('floor_150', 'story', 'epic', 70),
  ('floor_500', 'story', 'legendary', 80),
  ('unbreakable', 'story', 'rare', 90),
  ('hell_complete', 'story', 'epic', 100),
  ('hell_explorer', 'story', 'rare', 110),
  ('hell_master', 'story', 'legendary', 120),
  ('fast_clear', 'skill', 'common', 130),
  ('speed_demon', 'skill', 'uncommon', 140),
  ('precision_player', 'skill', 'uncommon', 150),
  ('personal_best', 'skill', 'common', 160),
  ('trap_whisperer', 'skill', 'rare', 170),
  ('perfect_run', 'skill', 'epic', 180),
  ('key_collector', 'skill', 'uncommon', 190),
  ('jumping_bean', 'skill', 'common', 200),
  ('jump_master', 'skill', 'uncommon', 210),
  ('no_skip', 'skill', 'uncommon', 220),
  ('unstoppable', 'skill', 'rare', 230),
  ('try_again', 'persist', 'common', 240),
  ('comeback', 'persist', 'uncommon', 250),
  ('determined', 'persist', 'rare', 260),
  ('persistent', 'persist', 'uncommon', 270),
  ('death_defier', 'persist', 'common', 280),
  ('marathoner', 'persist', 'uncommon', 290),
  ('dedicated', 'persist', 'rare', 300),
  ('veteran', 'persist', 'common', 310),
  ('community_explorer', 'explore', 'uncommon', 320),
  ('appreciator', 'appreciate', 'common', 330),
  ('instant_regret', 'secret', 'secret', 340),
  ('phoenix', 'secret', 'secret', 350),
  ('floor_250', 'story', 'legendary', 360),
  ('floor_350', 'story', 'legendary', 370)
on conflict (slug) do update set category = excluded.category, rarity = excluded.rarity;

create table if not exists public.player_achievements (
  user_id   uuid not null references public.profiles(id) on delete cascade,
  slug      text not null references public.player_achievement_defs(slug) on delete cascade,
  earned_at timestamptz not null default now(),
  source    text not null default 'client_observed' check (source = 'client_observed'),
  primary key (user_id, slug)                 -- one-time trophies are unique at the DATABASE level
);
create index if not exists idx_player_achievements_slug on public.player_achievements (slug);

-- Which trophy unlocks which title. 'creator' titles are proven by creator_achievements (server-verified).
create table if not exists public.achievement_titles (
  title_id         text primary key check (title_id ~ '^[a-z0-9_]{2,40}$'),
  source           text not null check (source in ('player','creator')),
  achievement_slug text not null
);
insert into public.achievement_titles (title_id, source, achievement_slug) values
  ('chaos_conqueror', 'player', 'floor_100'),
  ('the_unbreakable', 'player', 'unbreakable'),
  ('trap_whisperer', 'player', 'trap_whisperer'),
  ('architect_of_chaos', 'creator', 'architect_of_chaos'),
  ('community_favourite', 'creator', 'community_favorite'),
  ('master_architect', 'creator', 'creator_milestone'),
  ('chaos_legend', 'player', 'floor_500')
on conflict (title_id) do update set source = excluded.source, achievement_slug = excluded.achievement_slug;

create table if not exists public.achievement_profile (
  user_id        uuid primary key references public.profiles(id) on delete cascade,
  equipped_title text references public.achievement_titles(title_id) on delete set null,
  showcase       text[] not null default '{}' check (cardinality(showcase) <= 3),
  updated_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY — players may read THEIR OWN rows; nobody can write from the client
-- ---------------------------------------------------------------------------
alter table public.player_achievement_defs enable row level security;
alter table public.player_achievements     enable row level security;
alter table public.achievement_titles      enable row level security;
alter table public.achievement_profile     enable row level security;

drop policy if exists player_achievements_select_own on public.player_achievements;
create policy player_achievements_select_own on public.player_achievements for select using (user_id = auth.uid());
drop policy if exists achievement_titles_select_all on public.achievement_titles;
create policy achievement_titles_select_all on public.achievement_titles for select using (true);
drop policy if exists achievement_profile_select_own on public.achievement_profile;
create policy achievement_profile_select_own on public.achievement_profile for select using (user_id = auth.uid());
-- no insert/update/delete policies: only sync_my_achievements() (SECURITY DEFINER) writes these tables.

grant select on public.player_achievements, public.achievement_titles, public.achievement_profile to authenticated;

-- ---------------------------------------------------------------------------
-- 4. THE ONE WRITE PATH — identity comes from auth.uid(), never from the request body
-- ---------------------------------------------------------------------------
create or replace function public.sync_my_achievements(
  p_events       jsonb   default '[]'::jsonb,   -- [{"a":"slug","t":epoch_ms}, ...]  (max 100 considered)
  p_set_title    boolean default false,
  p_title        text    default null,           -- null/'' = unequip
  p_set_showcase boolean default false,
  p_showcase     text[]  default '{}'
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid  uuid := auth.uid();
  ev     jsonb;
  v_slug text;
  v_ms   numeric;
  v_ts   timestamptz;
  v_title text;
  v_show  text[];
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if not exists (select 1 from public.profiles where id = v_uid) then raise exception 'not found'; end if;

  -- 4a. record newly observed trophies (idempotent; unknown slugs ignored; future timestamps clamped)
  if jsonb_typeof(p_events) = 'array' then
    for ev in select e from jsonb_array_elements(p_events) as e limit 100 loop
      v_slug := ev ->> 'a';
      continue when v_slug is null;
      continue when not exists (select 1 from public.player_achievement_defs d where d.slug = v_slug);
      v_ms := case when (ev ->> 't') ~ '^[0-9]{10,14}$' then (ev ->> 't')::numeric else null end;
      v_ts := case when v_ms is null then now() else greatest(least(to_timestamp(v_ms / 1000.0), now()), timestamptz '2024-01-01') end;
      insert into public.player_achievements (user_id, slug, earned_at) values (v_uid, v_slug, v_ts)
      on conflict (user_id, slug) do nothing;
    end loop;
  end if;

  -- 4b. equip / unequip a title: only if the caller really owns the unlocking trophy
  if p_set_title then
    if p_title is null or p_title = '' then
      insert into public.achievement_profile (user_id, equipped_title) values (v_uid, null)
      on conflict (user_id) do update set equipped_title = null, updated_at = now();
    else
      select t.title_id into v_title
        from public.achievement_titles t
       where t.title_id = p_title
         and ( (t.source = 'player'  and exists (select 1 from public.player_achievements pa where pa.user_id = v_uid and pa.slug = t.achievement_slug))
            or (t.source = 'creator' and exists (select 1 from public.creator_achievements ca where ca.creator_id = v_uid and ca.achievement_slug = t.achievement_slug)) );
      if v_title is not null then
        insert into public.achievement_profile (user_id, equipped_title) values (v_uid, v_title)
        on conflict (user_id) do update set equipped_title = excluded.equipped_title, updated_at = now();
      end if;   -- otherwise silently ignored; the response tells the client what is really equipped
    end if;
  end if;

  -- 4c. showcase: up to 3 trophies the caller owns (either kind), de-duplicated, order kept
  if p_set_showcase then
    select coalesce(array(
      select s from (
        select u.s, min(u.ord) as o
          from unnest(coalesce(p_showcase, '{}')) with ordinality as u(s, ord)
         where exists (select 1 from public.player_achievements pa where pa.user_id = v_uid and pa.slug = u.s)
            or exists (select 1 from public.creator_achievements ca where ca.creator_id = v_uid and ca.achievement_slug = u.s)
         group by u.s
         order by o
         limit 3
      ) x
      order by x.o
    ), '{}'::text[]) into v_show;
    insert into public.achievement_profile (user_id, showcase) values (v_uid, v_show)
    on conflict (user_id) do update set showcase = excluded.showcase, updated_at = now();
  end if;

  return (
    select json_build_object(
      'unlocked', coalesce((select json_agg(json_build_object('id', pa.slug, 't', (extract(epoch from pa.earned_at) * 1000)::bigint) order by pa.earned_at)
                              from public.player_achievements pa where pa.user_id = v_uid), '[]'::json),
      'creator',  coalesce((select json_agg(json_build_object('id', ca.achievement_slug, 't', (extract(epoch from ca.achieved_at) * 1000)::bigint) order by ca.achieved_at)
                              from public.creator_achievements ca where ca.creator_id = v_uid), '[]'::json),
      'title',    (select ap.equipped_title from public.achievement_profile ap where ap.user_id = v_uid),
      'showcase', coalesce((select to_json(ap.showcase) from public.achievement_profile ap where ap.user_id = v_uid), '[]'::json)
    )
  );
end;
$$;

comment on function public.sync_my_achievements is
  'Records client-observed trophies for the CALLER (auth.uid()), applies a validated title/showcase change, and returns the caller''s full state. Idempotent; safe to replay.';

revoke all on function public.sync_my_achievements(jsonb, boolean, text, boolean, text[]) from public, anon;
grant execute on function public.sync_my_achievements(jsonb, boolean, text, boolean, text[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. PUBLIC PROFILE now also exposes the creator's equipped title + showcase (ids only; the game maps them to
--    names/icons from its own catalogue, so no free text can ever appear here). Same signature as before.
-- ---------------------------------------------------------------------------
create or replace function public.get_creator_profile(p_creator_id uuid)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result json;
  v_rank json;
begin
  select public.get_creator_rank(p_creator_id, 'most_played') into v_rank;

  select json_build_object(
    'id', s.creator_id,
    'username', s.username,
    'displayName', coalesce(s.display_name, s.username),
    'avatarUrl', s.avatar_url,
    'creatorSince', s.creator_since,
    'totalPublished', s.total_published,
    'totalPlays', s.total_plays,
    'totalLikes', s.total_likes,
    'totalFavorites', s.total_favorites,
    'rank', v_rank,
    'equippedTitle', (select ap.equipped_title from public.achievement_profile ap where ap.user_id = s.creator_id),
    'showcase', coalesce((select to_json(ap.showcase) from public.achievement_profile ap where ap.user_id = s.creator_id), '[]'::json),
    'achievements', coalesce((
      select json_agg(json_build_object('slug', a.achievement_slug, 'title', d.title, 'description', d.description, 'icon', d.icon, 'achievedAt', a.achieved_at) order by a.achieved_at)
      from public.creator_achievements a
      join public.achievement_defs d on d.slug = a.achievement_slug
      where a.creator_id = s.creator_id
    ), '[]'::json),
    'popularLevels', coalesce((
      select json_agg(json_build_object('id', l.id, 'title', l.title, 'plays', l.play_count, 'likes', l.like_count) order by l.play_count desc)
      from (
        select id, title, play_count, like_count
        from public.levels
        where creator_id = s.creator_id and status = 'published'
        order by play_count desc
        limit 10
      ) l
    ), '[]'::json)
  )
  into result
  from public.creator_stats s
  where s.creator_id = p_creator_id;

  return result;
end;
$$;

grant execute on function public.get_creator_profile(uuid) to anon, authenticated;

-- ============================================================================
-- OPTIONAL SMOKE TEST (run manually, then delete). Replace the uuid with a real profiles.id and run as that user
-- via the SQL editor's "role: authenticated" + JWT claims, or call the API route with a real Bearer token.
--   select public.sync_my_achievements('[{"a":"first_clear","t":1700000000000},{"a":"not_a_real_slug"}]'::jsonb);
--     -> unlocked contains first_clear only (unknown slug ignored); running it again changes nothing.
--   select public.sync_my_achievements('[]'::jsonb, true, 'chaos_legend');   -- not owned  -> title stays null
--   select public.sync_my_achievements('[{"a":"unbreakable"}]'::jsonb, true, 'the_unbreakable');  -> title equipped
--   select * from public.player_achievements;   -- as anon/another user: sees nothing of yours (RLS)
-- ============================================================================

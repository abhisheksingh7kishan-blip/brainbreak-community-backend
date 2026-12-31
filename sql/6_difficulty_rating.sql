-- ============================================================================
-- COMMUNITY WORLD — REAL DIFFICULTY RATINGS (run AFTER files 1-5; safe to re-run)
-- ============================================================================
-- WHY: public.levels.difficulty was never filled in by the game, so every level sat on its
-- default (3/5) and the "Complex" category could not mean anything.
-- NOW: the backend rates every level itself (api/_lib/levelDifficulty.js) from the stored level
-- data and writes the result here. Players can NOT write these columns (guard trigger below).
--   difficulty_score  0..100  (log of the expected number of attempts a first-time player needs)
--   difficulty_bars   0..5    0 = TOO SIMPLE ... 5 = ULTRA HARD   (what the Discover bars show)
--   difficulty_version        algorithm version; bumping it makes the backend re-rate everything
-- ============================================================================

alter table public.levels add column if not exists difficulty_score   numeric(4,1);
alter table public.levels add column if not exists difficulty_bars    smallint;
alter table public.levels add column if not exists difficulty_version smallint;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'levels_difficulty_score_range') then
    alter table public.levels add constraint levels_difficulty_score_range check (difficulty_score is null or difficulty_score between 0 and 100);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'levels_difficulty_bars_range') then
    alter table public.levels add constraint levels_difficulty_bars_range check (difficulty_bars is null or difficulty_bars between 0 and 5);
  end if;
end $$;

create index if not exists idx_levels_unrated on public.levels (id) where status = 'published' and difficulty_score is null;
create index if not exists idx_levels_difficulty_rank on public.levels (difficulty_score desc nulls last, id) where status = 'published';

-- ---- players can never write their own rating ------------------------------------------
-- A silent guard (not an error): for signed-in players / anon, the three rating columns are forced to
-- stay exactly as they were, so a normal publish/edit keeps working and a forged value is simply ignored.
create or replace function public.levels_guard_difficulty()
returns trigger language plpgsql as $$
declare
  v_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role', ''));
begin
  if v_role in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.difficulty_score := null; new.difficulty_bars := null; new.difficulty_version := null;
    else
      new.difficulty_score := old.difficulty_score; new.difficulty_bars := old.difficulty_bars; new.difficulty_version := old.difficulty_version;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists levels_guard_difficulty_trg on public.levels;
create trigger levels_guard_difficulty_trg before insert or update on public.levels
  for each row execute function public.levels_guard_difficulty();

-- ---- the ONLY way a rating is written: service-role only ------------------------------------------
create or replace function public.set_level_difficulty(p_level_id uuid, p_score numeric, p_bars smallint, p_version smallint)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.levels
     set difficulty_score   = least(greatest(p_score, 0), 100),
         difficulty_bars    = least(greatest(p_bars, 0), 5),
         difficulty_version = p_version,
         difficulty         = greatest(1, least(5, p_bars))     -- keep the old 1-5 column valid for anything still reading it
   where id = p_level_id;
end $$;
revoke all on function public.set_level_difficulty(uuid, numeric, smallint, smallint) from public, anon, authenticated;
grant execute on function public.set_level_difficulty(uuid, numeric, smallint, smallint) to service_role;

-- ---- single level lookup now carries the real rating ------------------------------------------
create or replace function public.get_level_public(p_level_id uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare result json;
begin
  select json_build_object(
    'id', l.id, 'name', l.title, 'description', l.description,
    'difficulty', l.difficulty,
    'difficultyBars', l.difficulty_bars,
    'difficultyScore', l.difficulty_score,
    'status', l.status,
    'creator', json_build_object('id', p.id, 'displayName', coalesce(p.display_name, p.username)),
    'stats', json_build_object('plays', l.play_count, 'likes', l.like_count, 'favorites', l.favorite_count)
  ) into result
  from public.levels l join public.profiles p on p.id = l.creator_id
  where l.id = p_level_id and (l.status = 'published' or l.creator_id = auth.uid());
  return result;
end $$;
grant execute on function public.get_level_public(uuid) to anon, authenticated;

-- ---- Discover: real ratings + "Complex" ranked by the real rating ------------------------------------------
create or replace function public.get_discover_levels(
  p_category text default 'recent',   -- 'most_played' | 'most_liked' | 'recent' | 'complex'  (defaults must match the original exactly)
  p_query text default null,
  p_page integer default 1,
  p_limit integer default 20
)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_page integer := greatest(coalesce(p_page, 1), 1);
  v_offset integer := (v_page - 1) * v_limit;
  v_order_col text;
  v_search text := nullif(trim(coalesce(p_query, '')), '');
  v_total bigint;
  v_items json;
begin
  v_order_col := case p_category
    when 'most_played' then 'play_count'
    when 'most_liked'  then 'like_count'
    when 'complex'     then 'difficulty_score'      -- the REAL computed rating, hardest first (unrated last)
    when 'recent'      then 'published_at'
    else null end;
  if v_order_col is null then raise exception 'unknown discover category: %', p_category; end if;

  if v_search is not null then
    execute format('select count(*) from public.levels where status = ''published'' and title ilike %L', '%' || v_search || '%') into v_total;
  else
    select count(*) into v_total from public.levels where status = 'published';
  end if;

  execute format(
    'select coalesce(json_agg(row), ''[]''::json) from (
       select json_build_object(
         ''id'', l.id, ''name'', l.title,
         ''difficulty'', l.difficulty,
         ''difficultyBars'', l.difficulty_bars,
         ''difficultyScore'', l.difficulty_score,
         ''creator'', json_build_object(''id'', p.id, ''displayName'', coalesce(p.display_name, p.username)),
         ''stats'', json_build_object(''plays'', l.play_count, ''likes'', l.like_count, ''favorites'', l.favorite_count),
         ''publishedAt'', l.published_at
       ) as row
       from public.levels l join public.profiles p on p.id = l.creator_id
       where l.status = ''published'' %s
       order by %I desc nulls last, l.id
       limit %L offset %L
     ) t',
    case when v_search is not null then format('and l.title ilike %L', '%' || v_search || '%') else '' end,
    v_order_col, v_limit, v_offset
  ) into v_items;

  return json_build_object('category', p_category, 'page', v_page, 'limit', v_limit, 'total', v_total, 'items', v_items);
end $$;
grant execute on function public.get_discover_levels(text, text, integer, integer) to anon, authenticated;

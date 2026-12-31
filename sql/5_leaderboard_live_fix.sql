-- ============================================================================
-- COMMUNITY WORLD — LEADERBOARD LIVE FIX (run AFTER files 1-4; safe to re-run)
-- ============================================================================
-- WHY: the leaderboard used to read public.creator_leaderboard_cache, a
-- MATERIALIZED VIEW. Postgres never updates those by itself - it only changes
-- when the daily cron (03:00) successfully runs. So:
--   * a brand-new creator did not appear until the next refresh,
--   * a renamed creator kept the OLD name (the name was frozen in the snapshot),
--   * likes / favorites / plays only moved once a day,
--   * and if CRON_SECRET was never set, the refresh never ran at all.
-- FIX: rank directly from the live public.creator_stats view, so every like,
-- play, publish and rename is visible on the very next request.
-- Who is listed: anyone with >= 1 published level, OR anyone who has chosen
-- their own name (display_name differs from the auto-generated username) -
-- so a new creator shows up the moment they register, even before publishing.
-- ============================================================================

create index if not exists idx_levels_creator_published
  on public.levels (creator_id) where status = 'published';

create or replace view public.creator_leaderboard_live as
select
  s.creator_id, s.username, s.display_name, s.avatar_url, s.creator_since,
  s.total_published, s.total_plays, s.total_likes, s.total_favorites,
  s.levels_over_1k_plays, s.levels_over_10k_plays, s.levels_over_100k_plays,
  (s.levels_over_1k_plays + s.levels_over_10k_plays + s.levels_over_100k_plays) as popular_level_score,
  s.last_published_at, s.first_published_at
from public.creator_stats s
where s.total_published > 0
   or (s.display_name is not null
       and btrim(s.display_name) <> ''
       and s.display_name is distinct from s.username);

comment on view public.creator_leaderboard_live is
  'Live (never stale) list of rankable creators. Replaces the materialized creator_leaderboard_cache for every read path.';

-- ---- paginated leaderboard: same signature + output as before, now LIVE ----
create or replace function public.get_creator_leaderboard(
  p_category text,
  p_page integer default 1,
  p_limit integer default 25
)
returns table (
  rank bigint,
  creator_id uuid,
  username text,
  display_name text,
  avatar_url text,
  creator_since timestamptz,
  value bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_offset integer;
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_page integer := greatest(coalesce(p_page, 1), 1);
  v_order_col text;
begin
  v_offset := (v_page - 1) * v_limit;

  v_order_col := case p_category
    when 'most_played'     then 'total_plays'
    when 'most_liked'      then 'total_likes'
    when 'most_published'  then 'total_published'
    when 'most_favorited'  then 'total_favorites'
    when 'popular_levels'  then 'popular_level_score'
    else null
  end;

  if v_order_col is null then
    raise exception 'unknown leaderboard category: %', p_category;
  end if;

  return query execute format(
    'select
       row_number() over (order by %1$I desc, creator_id) + $1 as rank,
       creator_id, username, display_name, avatar_url, creator_since,
       %1$I::bigint as value
     from public.creator_leaderboard_live
     order by %1$I desc, creator_id
     limit $2 offset $1',
    v_order_col
  ) using v_offset, v_limit;
end;
$$;

grant execute on function public.get_creator_leaderboard(text, integer, integer) to anon, authenticated;

-- ---- exact rank of ONE creator (used by "Your Stats"), now LIVE as well ----
create or replace function public.get_creator_rank(
  p_creator_id uuid,
  p_category text default 'most_played'
)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_order_col text;
  v_total bigint;
  v_rank bigint;
  v_value bigint;
begin
  v_order_col := case p_category
    when 'most_played'    then 'total_plays'
    when 'most_liked'     then 'total_likes'
    when 'most_published' then 'total_published'
    when 'most_favorited' then 'total_favorites'
    when 'popular_levels' then 'popular_level_score'
    else null
  end;
  if v_order_col is null then
    raise exception 'unknown leaderboard category: %', p_category;
  end if;

  select count(*) into v_total from public.creator_leaderboard_live;

  execute format(
    'select rank, value from (
       select creator_id, row_number() over (order by %1$I desc, creator_id) as rank, %1$I::bigint as value
       from public.creator_leaderboard_live
     ) ranked where creator_id = $1',
    v_order_col
  ) into v_rank, v_value using p_creator_id;

  return json_build_object('category', p_category, 'rank', v_rank, 'value', v_value, 'totalCreators', v_total);
end;
$$;

grant execute on function public.get_creator_rank(uuid, text) to anon, authenticated;

-- ============================================================================
-- COMMUNITY WORLD - 10 STORAGE DIET  (run AFTER files 1-9; safe to re-run)
-- ============================================================================
-- GOAL: keep the Supabase database as small as possible (500 MB free tier) WITHOUT changing any API,
-- any response shape, or any stored level (level_data is not touched at all).
--
-- WHAT THIS DOES
--   A. Drops the creator_leaderboard_cache MATERIALIZED VIEW + its 5 indexes. Since file 5 nothing reads it
--      any more (the leaderboard ranks from the live view), so it was a full duplicate of every creator row.
--   B. level_play_cooldowns: it kept one row per (level, player) FOREVER, but a row is only useful for 30
--      seconds. Now stale rows are deleted on the fly, the table stays tiny, and its useless index is swapped
--      for one that makes that cleanup instant.
--   C. Slims the achievement tables: removes the constant 'client_observed' text column that was stored on
--      EVERY player_achievements row, and two indexes that duplicated the primary keys.
--   D. run_housekeeping(): one daily job (the existing Vercel cron already calls it - no new function, no
--      Vercel change) that deletes data nobody can see any more:
--        * level_play_stats_daily rows older than 90 days
--        * level_challenges older than 30 days (the game only ever shows 30 days; rows used to live 60)
--        * level_reports that were already reviewed/dismissed more than 60 days ago
--        * stale play cooldowns
--      Change the three numbers in v_stats_days / v_challenge_days / v_report_days below if you want.
--   E. Locks the housekeeping/refresh functions to the service role (they were callable by anyone before).
--
-- SPACE IS NOT RETURNED TO SUPABASE UNTIL YOU RUN 11_reclaim_space.sql (deleting rows alone does not shrink
-- the files on disk). Run this file first, then 11.
-- ============================================================================


-- ============================================================================
-- A. DROP THE UNUSED LEADERBOARD SNAPSHOT (indexes go with it)
-- ============================================================================
drop materialized view if exists public.creator_leaderboard_cache;


-- ============================================================================
-- B. PLAY COOLDOWNS: tiny forever
-- ============================================================================
truncate table public.level_play_cooldowns;         -- anti-spam scratch data only; worst case one play counts twice in 30 s
drop index if exists public.idx_level_play_cooldowns_user;
create index if not exists idx_level_play_cooldowns_time on public.level_play_cooldowns (last_played_at);

-- Same name/signature/behaviour as file 4, plus a bounded cleanup of stale cooldown rows.
create or replace function public.register_level_play(p_level_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status public.level_status;
  v_last timestamptz;
  v_cooldown interval := interval '30 seconds';
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;

  select status into v_status from public.levels where id = p_level_id;
  if not found then
    raise exception 'level not found';
  end if;
  if v_status <> 'published' then
    raise exception 'only published levels can be played';
  end if;

  -- storage diet: a cooldown row older than 10 minutes can never matter again -> delete a few per call
  delete from public.level_play_cooldowns
   where ctid in (select ctid from public.level_play_cooldowns
                   where last_played_at < now() - interval '10 minutes' limit 50);

  select last_played_at into v_last
    from public.level_play_cooldowns
    where level_id = p_level_id and user_id = auth.uid();

  if v_last is not null and v_last > now() - v_cooldown then
    return; -- within cooldown: not an error, just not counted again
  end if;

  insert into public.level_play_cooldowns (level_id, user_id, last_played_at)
    values (p_level_id, auth.uid(), now())
    on conflict (level_id, user_id) do update set last_played_at = excluded.last_played_at;

  perform set_config('app.bypass_level_guard', 'true', true);
  update public.levels set play_count = play_count + 1 where id = p_level_id;

  insert into public.level_play_stats_daily (level_id, play_date, plays)
  values (p_level_id, current_date, 1)
  on conflict (level_id, play_date) do update
    set plays = public.level_play_stats_daily.plays + 1;
end;
$$;


-- ============================================================================
-- C. SLIMMER ACHIEVEMENT TABLES (same data, fewer bytes per row)
-- ============================================================================
-- 'source' only ever held the single value 'client_observed' (16 bytes on every row). No function reads it.
alter table public.player_achievements drop column if exists source;
-- both indexes below duplicate what the primary keys already provide (queries always filter by user first)
drop index if exists public.idx_player_achievements_slug;
drop index if exists public.idx_creator_achievements_creator;


-- ============================================================================
-- D. DAILY HOUSEKEEPING
-- ============================================================================
create or replace function public.run_housekeeping()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stats_days     integer := 90;   -- daily play-count history kept
  v_challenge_days integer := 30;   -- friend challenges kept (the game shows 30 days)
  v_report_days    integer := 60;   -- reviewed/dismissed reports kept
  v_n   integer;
  v_cd  bigint := 0;
  v_st  bigint := 0;
  v_ch  bigint := 0;
  v_rp  bigint := 0;
  i     integer;
begin
  delete from public.level_play_cooldowns where last_played_at < now() - interval '10 minutes';
  get diagnostics v_cd = row_count;

  -- batched so a big backlog can never hit a statement timeout; the next daily run continues where this stopped
  for i in 1..20 loop
    delete from public.level_play_stats_daily
     where ctid in (select ctid from public.level_play_stats_daily where play_date < current_date - v_stats_days limit 5000);
    get diagnostics v_n = row_count;
    v_st := v_st + v_n;
    exit when v_n < 5000;
  end loop;

  for i in 1..20 loop
    delete from public.level_challenges
     where ctid in (select ctid from public.level_challenges where created_at < now() - make_interval(days => v_challenge_days) limit 5000);
    get diagnostics v_n = row_count;
    v_ch := v_ch + v_n;
    exit when v_n < 5000;
  end loop;

  for i in 1..20 loop
    delete from public.level_reports
     where ctid in (select ctid from public.level_reports
                     where status::text <> 'pending' and created_at < now() - make_interval(days => v_report_days) limit 5000);
    get diagnostics v_n = row_count;
    v_rp := v_rp + v_n;
    exit when v_n < 5000;
  end loop;

  return json_build_object('cooldowns', v_cd, 'dailyStats', v_st, 'challenges', v_ch, 'reports', v_rp);
end;
$$;

-- The Vercel cron already calls refresh_creator_leaderboard_cache() every day. The snapshot it used to refresh is
-- gone (section A), so that name now simply runs the housekeeping. No Vercel / JS change needed.
create or replace function public.refresh_creator_leaderboard_cache()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.run_housekeeping();
end;
$$;

comment on function public.run_housekeeping is 'Daily storage housekeeping (see 10_storage_diet.sql). Service role only.';

-- ============================================================================
-- E. ONLY THE TRUSTED BACKEND MAY CALL THESE
-- ============================================================================
revoke all on function public.run_housekeeping()                    from public, anon, authenticated;
revoke all on function public.refresh_creator_leaderboard_cache()   from public, anon, authenticated;
grant execute on function public.run_housekeeping()                  to service_role;
grant execute on function public.refresh_creator_leaderboard_cache() to service_role;

-- one-time first run so the old backlog goes away right now (returns the number of rows removed per area)
select public.run_housekeeping() as removed_now;

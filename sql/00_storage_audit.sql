-- ============================================================================
-- 00 STORAGE AUDIT  (READ-ONLY - changes nothing, safe to run any time)
-- Run each block separately in Supabase -> SQL Editor and send me the results.
-- It shows WHERE your 500 MB is really going, so the next squeeze targets the real hog.
-- ============================================================================

-- BLOCK 1: total database size
select pg_size_pretty(pg_database_size(current_database())) as database_size;

-- BLOCK 2: the 25 biggest tables/indexes (data + indexes + toast), including the AUTH schema
select n.nspname as schema, c.relname as name,
       case c.relkind when 'r' then 'table' when 'm' then 'matview' when 'i' then 'index' end as kind,
       pg_size_pretty(pg_total_relation_size(c.oid)) as total_size,
       c.reltuples::bigint as approx_rows
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r','m')
  and n.nspname in ('public','auth','storage','realtime','supabase_functions','extensions','vault','graphql','graphql_public','net')
order by pg_total_relation_size(c.oid) desc
limit 25;

-- BLOCK 3: exact row counts of the tables that matter (cheap, tables are small enough)
select 'profiles' t, count(*) from public.profiles
union all select 'levels', count(*) from public.levels
union all select 'level_versions', count(*) from public.level_versions
union all select 'level_likes', count(*) from public.level_likes
union all select 'level_favorites', count(*) from public.level_favorites
union all select 'level_play_stats_daily', count(*) from public.level_play_stats_daily
union all select 'level_play_cooldowns', count(*) from public.level_play_cooldowns
union all select 'level_reports', count(*) from public.level_reports
union all select 'creator_achievements', count(*) from public.creator_achievements
union all select 'player_achievements', count(*) from public.player_achievements
union all select 'level_challenges', count(*) from public.level_challenges
union all select 'auth.users', count(*) from auth.users
union all select 'auth.users (anonymous)', count(*) from auth.users where is_anonymous
union all select 'auth.sessions', count(*) from auth.sessions
union all select 'auth.refresh_tokens', count(*) from auth.refresh_tokens;

-- BLOCK 4: how big is ONE stored level on average, and how many versions per level?
select count(*) as levels,
       pg_size_pretty(avg(pg_column_size(level_data))::bigint) as avg_level_data,
       pg_size_pretty(sum(pg_column_size(level_data))::bigint) as all_level_data
from public.levels;

-- BLOCK 5: the columns of level_versions (so the optional version-pruning script can be matched to your real schema)
select column_name, data_type from information_schema.columns
where table_schema = 'public' and table_name = 'level_versions' order by ordinal_position;

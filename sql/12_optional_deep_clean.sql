-- ============================================================================
-- 12 OPTIONAL DEEP CLEAN  (read the notes - run only the parts you want)
-- ============================================================================
-- Run 00_storage_audit.sql first. These two parts target what usually eats a Supabase free project:
--   PART 1  old versions of republished levels (every republish stores a FULL extra copy of the level)
--   PART 2  abandoned anonymous players (every install = one auth user + sessions + refresh tokens + profile)
-- Neither part touches level_data of live levels or anything a player can see.
-- ============================================================================


-- ============================================================================
-- PART 1 - LEVEL VERSION HISTORY: keep only the newest N versions per level
-- ============================================================================
-- Needs level_versions(id, level_id, version_number). The function checks that at runtime and stops with a clear
-- message if your table differs (then send me BLOCK 5 of the audit). It never deletes the newest N versions
-- and never deletes a version that levels.current_version_id points at.
create or replace function public.prune_level_versions(p_keep integer default 3, p_level_id uuid default null)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cols    integer;
  v_has_cur boolean;
  v_n       bigint := 0;
begin
  select count(*) into v_cols from information_schema.columns
   where table_schema = 'public' and table_name = 'level_versions' and column_name in ('id', 'level_id', 'version_number');
  if v_cols < 3 then
    raise exception 'level_versions does not have id/level_id/version_number - run 00_storage_audit.sql BLOCK 5 and send me the result';
  end if;
  select exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'levels' and column_name = 'current_version_id') into v_has_cur;

  execute format($q$
    delete from public.level_versions v
     where v.version_number <= (select max(x.version_number) from public.level_versions x where x.level_id = v.level_id) - %1$s
       and (%2$L::uuid is null or v.level_id = %2$L::uuid)
       %3$s
  $q$,
    greatest(coalesce(p_keep, 3), 1),
    p_level_id,
    case when v_has_cur then 'and not exists (select 1 from public.levels l where l.current_version_id = v.id)' else '' end);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.prune_level_versions(integer, uuid) from public, anon, authenticated;
grant execute on function public.prune_level_versions(integer, uuid) to service_role;

-- Prune everything once now (keeps the newest 3 versions of every level). Then run vacuum from file 11 on level_versions.
-- select public.prune_level_versions(3);
-- (the updated publish.js also prunes the one level being republished, automatically, after this function exists)


-- ============================================================================
-- PART 2 - ABANDONED ANONYMOUS PLAYERS
-- ============================================================================
-- Candidates: anonymous sign-ins not seen for 60+ days that NEVER created/liked/favorited/reported anything,
-- never earned a synced trophy, never got/sent a challenge and never chose a creator name.
-- Their game progress lives on the phone, not here; if such a player returns, the game just signs in anonymously
-- again (COMMUNITY_AUTH.ensureSession) and starts a fresh community identity.
--
-- STEP 1 - DRY RUN (changes nothing): how many would go?
select count(*) as would_be_deleted
from auth.users u
where u.is_anonymous
  and coalesce(u.last_sign_in_at, u.created_at) < now() - interval '60 days'
  and not exists (select 1 from public.levels l               where l.creator_id  = u.id)
  and not exists (select 1 from public.level_likes x          where x.user_id     = u.id)
  and not exists (select 1 from public.level_favorites x      where x.user_id     = u.id)
  and not exists (select 1 from public.level_reports x        where x.reporter_id = u.id)
  and not exists (select 1 from public.player_achievements x  where x.user_id     = u.id)
  and not exists (select 1 from public.creator_achievements x where x.creator_id  = u.id)
  and not exists (select 1 from public.level_challenges x     where x.from_user = u.id or x.to_user = u.id)
  and not exists (select 1 from public.profiles p where p.id = u.id and p.display_name is not null and p.display_name is distinct from p.username);

-- STEP 2 - THE ACTUAL DELETE (run only after the dry run number looks right; it removes up to 5000 per run,
-- run it again until it reports 0). Deleting an auth user cascades to its profile, sessions and refresh tokens.
-- delete from auth.users
--  where id in (
--    select u.id from auth.users u
--    where u.is_anonymous
--      and coalesce(u.last_sign_in_at, u.created_at) < now() - interval '60 days'
--      and not exists (select 1 from public.levels l               where l.creator_id  = u.id)
--      and not exists (select 1 from public.level_likes x          where x.user_id     = u.id)
--      and not exists (select 1 from public.level_favorites x      where x.user_id     = u.id)
--      and not exists (select 1 from public.level_reports x        where x.reporter_id = u.id)
--      and not exists (select 1 from public.player_achievements x  where x.user_id     = u.id)
--      and not exists (select 1 from public.creator_achievements x where x.creator_id  = u.id)
--      and not exists (select 1 from public.level_challenges x     where x.from_user = u.id or x.to_user = u.id)
--      and not exists (select 1 from public.profiles p where p.id = u.id and p.display_name is not null and p.display_name is distinct from p.username)
--    limit 5000);
-- afterwards (one statement at a time, as in file 11):  vacuum (full, analyze) auth.users;  vacuum (full, analyze) auth.refresh_tokens;  vacuum (full, analyze) auth.sessions;

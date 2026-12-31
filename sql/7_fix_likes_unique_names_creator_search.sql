-- ============================================================================
-- COMMUNITY WORLD — LIKES FIX + UNIQUE CREATOR NAMES + CREATOR SEARCH
-- Run AFTER files 1-6 (needs the creator_leaderboard_live view from file 5). Safe to re-run.
-- ============================================================================

-- ============================================================================
-- PART 1 — WHY LIKES / FAVORITES NEVER STUCK  (the root cause)
-- ============================================================================
-- like_level() inserts a row into level_likes; the trigger handle_level_like_change() then does
--   UPDATE levels SET like_count = like_count + 1
-- but the guard trigger levels_guard_update() on `levels` REFUSES any change to like_count /
-- favorite_count unless the transaction flag app.bypass_level_guard = 'true' is set (or the caller is
-- service_role). Every other function that touches those counters (publish_level, register_level_play...)
-- sets that flag - these two triggers did not. So every like/favorite raised
-- "statistics cannot be modified directly", the whole transaction rolled back, nothing was stored,
-- and the game put the count back to 0. The fix: set the same flag inside both trigger functions.
create or replace function public.handle_level_like_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('app.bypass_level_guard', 'true', true);
  if tg_op = 'INSERT' then
    update public.levels set like_count = like_count + 1 where id = new.level_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.levels set like_count = greatest(like_count - 1, 0) where id = old.level_id;
    return old;
  end if;
  return null;
end;
$$;

create or replace function public.handle_level_favorite_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('app.bypass_level_guard', 'true', true);
  if tg_op = 'INSERT' then
    update public.levels set favorite_count = favorite_count + 1 where id = new.level_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.levels set favorite_count = greatest(favorite_count - 1, 0) where id = old.level_id;
    return old;
  end if;
  return null;
end;
$$;

-- Heal the counters once: make every level's cached counts equal the real number of rows.
do $$
begin
  perform set_config('app.bypass_level_guard', 'true', true);
  update public.levels l
     set like_count = (select count(*) from public.level_likes x where x.level_id = l.id)
   where l.like_count is distinct from (select count(*) from public.level_likes x where x.level_id = l.id);
  update public.levels l
     set favorite_count = (select count(*) from public.level_favorites x where x.level_id = l.id)
   where l.favorite_count is distinct from (select count(*) from public.level_favorites x where x.level_id = l.id);
end $$;


-- ============================================================================
-- PART 2 — UNIQUE CREATOR NAMES
-- ============================================================================
-- Two names count as the SAME when they match ignoring upper/lower case, spaces, "_" and "-":
-- "Troll King", "troll_king", "TrollKing" and "TROLL-KING" are all one name, so nobody can
-- impersonate another creator with a look-alike.
create or replace function public.display_name_key(p_name text)
returns text
language sql
immutable
parallel safe
as $$
  select lower(regexp_replace(coalesce(p_name, ''), '[\s_\-]+', '', 'g'))
$$;

-- Existing duplicates would make the unique index fail, so first give the NEWER holders of a taken
-- name a numbered suffix ("Neo" -> "Neo_2"). The oldest account keeps the plain name.
do $$
declare
  v_round integer := 0;
  v_changed integer;
begin
  loop
    with ranked as (
      select id, display_name,
             row_number() over (partition by public.display_name_key(display_name) order by created_at, id) as rn
        from public.profiles
       where display_name is not null and public.display_name_key(display_name) <> ''
    )
    update public.profiles p
       set display_name = left(r.display_name, 55) || '_' || r.rn
      from ranked r
     where p.id = r.id and r.rn > 1;
    get diagnostics v_changed = row_count;
    exit when v_changed = 0 or v_round >= 6;
    v_round := v_round + 1;
  end loop;
end $$;

-- The database itself now guarantees uniqueness (also stops anyone bypassing the API with a raw PATCH).
create unique index if not exists uq_profiles_display_name_key
  on public.profiles (public.display_name_key(display_name))
  where display_name is not null and public.display_name_key(display_name) <> '';

-- The one sanctioned way to change a name - now rejects a name that is already taken.
create or replace function public.update_display_name(p_display_name text)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := btrim(regexp_replace(coalesce(p_display_name, ''), '\s+', ' ', 'g'));
  v_profile public.profiles;
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;
  if v_name = '' or public.display_name_key(v_name) = '' then
    raise exception 'display name cannot be empty';
  end if;
  if char_length(v_name) > 60 then
    raise exception 'display name too long';
  end if;
  if v_name ~ '[\x00-\x1F\x7F]' then
    raise exception 'display name contains unsupported characters';
  end if;

  if exists (
    select 1 from public.profiles
     where id <> auth.uid()
       and display_name is not null
       and public.display_name_key(display_name) = public.display_name_key(v_name)
  ) then
    raise exception 'display name already taken';
  end if;

  begin
    update public.profiles
       set display_name = v_name
     where id = auth.uid()
    returning * into v_profile;
  exception when unique_violation then
    raise exception 'display name already taken';   -- two players grabbing the same name at the same instant
  end;

  if v_profile.id is null then
    raise exception 'profile not found';
  end if;
  return v_profile;
end;
$$;
grant execute on function public.update_display_name(text) to authenticated;

-- Live "is this name free?" check for the game's name box (your own current name counts as free).
create or replace function public.is_display_name_available(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.display_name_key(p_name) <> ''
     and not exists (
       select 1 from public.profiles
        where display_name is not null
          and public.display_name_key(display_name) = public.display_name_key(p_name)
          and id is distinct from auth.uid()
     );
$$;
grant execute on function public.is_display_name_available(text) to anon, authenticated;


-- ============================================================================
-- PART 3 — CREATOR SEARCH (the search bar on the Creators page)
-- ============================================================================
-- Searches the same live list the leaderboards use. Best matches first: exact name, then names that
-- START with the text, then names that merely contain it; ties go to the creator with more plays.
create or replace function public.search_creators(p_query text, p_limit integer default 25)
returns table (
  creator_id uuid,
  username text,
  display_name text,
  avatar_url text,
  creator_since timestamptz,
  total_published bigint,
  total_plays bigint,
  total_likes bigint,
  total_favorites bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_q text := left(lower(btrim(coalesce(p_query, ''))), 40);
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 50);
  v_like text;
begin
  if char_length(v_q) = 0 then
    return;
  end if;
  -- escape LIKE wildcards so a search for "100%" or "a_b" is treated literally
  v_like := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');

  return query
    select l.creator_id,
           l.username::text,
           l.display_name::text,
           l.avatar_url::text,
           l.creator_since,
           l.total_published::bigint,
           l.total_plays::bigint,
           l.total_likes::bigint,
           l.total_favorites::bigint
      from public.creator_leaderboard_live l
     where lower(coalesce(l.display_name, l.username)) like '%' || v_like || '%' escape '\'
     order by (lower(coalesce(l.display_name, l.username)) = v_q) desc,
              (lower(coalesce(l.display_name, l.username)) like v_like || '%' escape '\') desc,
              l.total_plays desc,
              l.creator_id
     limit v_limit;
end;
$$;
grant execute on function public.search_creators(text, integer) to anon, authenticated;

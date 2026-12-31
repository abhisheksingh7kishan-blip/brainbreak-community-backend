-- ============================================================================
-- DELETE A PLAYER'S ONLINE DATA (migration 15). Safe to re-run. Run AFTER 13.
-- Used by (a) the in-game "Delete my online data" button and (b) Admin -> Creators -> Erase data.
--
-- It does not need to know your table names: it finds EVERY table in `public` that points at the player
-- (or at one of the player's levels) through a foreign key and deletes those rows, then deletes the
-- profile and finally the sign-in account itself (which removes the email + password).
-- It is ONE transaction: if anything cannot be removed, nothing is changed and an error is raised.
-- Kept on purpose: creator_bans (so a restricted creator cannot simply wipe the restriction),
-- and the infrastructure providers' own logs/backups.
-- ============================================================================
create or replace function public.delete_user_data(p_user uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_levels uuid[];
  n integer;
  total integer := 0;
  progress boolean;
  pass integer;
begin
  if p_user is null then raise exception 'user required'; end if;
  if exists (select 1 from public.profiles where id = p_user and role = 'admin') then
    raise exception 'admin accounts cannot be deleted here';
  end if;

  perform set_config('app.bypass_level_guard', 'true', true);
  select coalesce(array_agg(id), '{}') into v_levels from public.levels where creator_id = p_user;

  -- Rows in other tables that depend on this player / these levels. Several passes, because a table can be
  -- blocked by another table's foreign key until that one is cleared first.
  for pass in 1..8 loop
    progress := false;
    for r in
      select c.conrelid::regclass as tbl, a.attname as col, c.confrelid as ref
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      where c.contype = 'f'
        and array_length(c.conkey, 1) = 1
        and c.confrelid in ('public.levels'::regclass, 'public.profiles'::regclass, 'auth.users'::regclass)
        and c.conrelid <> 'public.profiles'::regclass
        and (select n2.nspname from pg_class k join pg_namespace n2 on n2.oid = k.relnamespace where k.oid = c.conrelid) = 'public'
    loop
      begin
        if r.ref = 'public.levels'::regclass then
          execute format('delete from %s where %I = any($1)', r.tbl, r.col) using v_levels;
        else
          execute format('delete from %s where %I = $1', r.tbl, r.col) using p_user;
        end if;
        get diagnostics n = row_count;
        if n > 0 then progress := true; total := total + n; end if;
      exception when others then
        null;   -- blocked this pass; retried on the next pass
      end;
    end loop;
    exit when not progress;
  end loop;

  -- These two MUST succeed (otherwise the whole thing rolls back).
  delete from public.levels where creator_id = p_user;
  delete from public.profiles where id = p_user;
  delete from auth.users where id = p_user;
  get diagnostics n = row_count;
  if n = 0 then
    -- profile row may have existed without an auth user (should not happen) - not an error
    null;
  end if;
  if exists (select 1 from public.profiles where id = p_user) then
    raise exception 'could not remove profile';
  end if;
  return total + 1;
end $$;

revoke all on function public.delete_user_data(uuid) from public, anon, authenticated;
grant execute on function public.delete_user_data(uuid) to service_role;

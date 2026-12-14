-- Keep SECURITY DEFINER helpers used by community RLS policies out of
-- PostgREST's exposed public schema. Their return values only describe the
-- current authenticated user, and the app does not call them through RPC.
begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

alter function public.is_community_moderator() set schema private;
alter function public.is_community_suspended() set schema private;
alter function public.is_community_banned() set schema private;

create or replace function private.is_community_moderator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.community_moderators
    where user_id = auth.uid()
  );
$$;

create or replace function private.is_community_banned()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.community_bans
    where user_id = auth.uid()
  );
$$;

create or replace function private.is_community_suspended()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_community_banned()
    or exists (
      select 1
      from public.community_suspensions
      where user_id = auth.uid()
        and (expires_at is null or expires_at > now())
    );
$$;

revoke all on function private.is_community_moderator() from public, anon, authenticated;
revoke all on function private.is_community_suspended() from public, anon, authenticated;
revoke all on function private.is_community_banned() from public, anon, authenticated;

grant execute on function private.is_community_moderator() to authenticated;
grant execute on function private.is_community_suspended() to authenticated;
grant execute on function private.is_community_banned() to authenticated;

commit;

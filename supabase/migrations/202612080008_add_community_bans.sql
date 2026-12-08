-- A community ban is permanent until a moderator removes it.
create table if not exists public.community_bans (
  user_id uuid primary key references auth.users(id) on delete cascade,
  moderator_id uuid not null references auth.users(id),
  reason text not null default '',
  created_at timestamptz not null default now()
);

alter table public.community_bans enable row level security;

create or replace function public.is_community_banned()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.community_bans
    where user_id = auth.uid()
  );
$$;

revoke all on function public.is_community_banned() from public;
grant execute on function public.is_community_banned() to authenticated;

revoke all on table public.community_bans from anon, authenticated;
grant select, insert, delete on table public.community_bans to authenticated;

create policy "Members and moderators read community bans"
  on public.community_bans for select to authenticated
  using (user_id = auth.uid() or public.is_community_moderator());

create policy "Moderators ban non-moderator members"
  on public.community_bans for insert to authenticated
  with check (
    public.is_community_moderator()
    and user_id <> auth.uid()
    and not exists (
      select 1 from public.community_moderators moderator
      where moderator.user_id = community_bans.user_id
    )
  );

create policy "Moderators remove community bans"
  on public.community_bans for delete to authenticated
  using (public.is_community_moderator());

-- Bans also prevent posting, commenting, and reacting through existing policies.
create or replace function public.is_community_suspended()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_community_banned()
    or exists (
      select 1 from public.community_suspensions
      where user_id = auth.uid()
        and (expires_at is null or expires_at > now())
    );
$$;

-- Members with a ban cannot read any community posts. Moderators retain access.
drop policy if exists "Members see published posts and moderators see all" on public.community_posts;
create policy "Members see published posts and moderators see all"
  on public.community_posts for select to authenticated
  using (
    public.is_community_moderator()
    or (
      not public.is_community_banned()
      and status = 'published'
      and not exists (
        select 1 from public.community_blocks
        where (blocker_id = auth.uid() and blocked_id = user_id)
           or (blocker_id = user_id and blocked_id = auth.uid())
      )
    )
  );

drop policy if exists "Members read comments on visible posts" on public.community_comments;
create policy "Members read comments on visible posts"
  on public.community_comments for select to authenticated
  using (
    public.is_community_moderator()
    or (
      not public.is_community_banned()
      and exists (
        select 1 from public.community_posts p
        where p.id = post_id and p.status = 'published'
      )
    )
  );

drop policy if exists "Members read reactions on visible posts" on public.community_reactions;
create policy "Members read reactions on visible posts"
  on public.community_reactions for select to authenticated
  using (
    public.is_community_moderator()
    or (
      not public.is_community_banned()
      and exists (
        select 1 from public.community_posts p
        where p.id = post_id and p.status = 'published'
      )
    )
  );

drop policy if exists "Members report visible posts" on public.community_reports;
create policy "Members report visible posts"
  on public.community_reports for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and not public.is_community_banned()
    and exists (
      select 1 from public.community_posts p
      where p.id = post_id and p.status = 'published'
    )
  );

drop policy if exists "Reporters and moderators can read reports" on public.community_reports;
create policy "Reporters and moderators can read reports"
  on public.community_reports for select to authenticated
  using (
    public.is_community_moderator()
    or (reporter_id = auth.uid() and not public.is_community_banned())
  );

create table if not exists public.community_moderators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_at timestamptz not null default now()
);

create or replace function public.is_community_moderator()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.community_moderators
    where user_id = auth.uid()
  );
$$;




create table if not exists public.community_suspensions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  moderator_id uuid not null references auth.users(id),
  reason text not null default '',
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function public.is_community_suspended()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.community_suspensions
    where user_id = auth.uid()
      and (expires_at is null or expires_at > now())
  );
$$;

create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  username text not null,
  post_type text not null default 'general' check (post_type in ('general', 'training', 'nutrition')),
  body text not null check (char_length(body) between 1 and 1200),
  status text not null default 'published' check (status in ('published', 'hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.community_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  username text not null,
  body text not null check (char_length(body) between 1 and 600),
  created_at timestamptz not null default now()
);

create table if not exists public.community_reactions (
  post_id uuid not null references public.community_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.community_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (char_length(reason) between 3 and 500),
  status text not null default 'open' check (status in ('open', 'reviewed')),
  created_at timestamptz not null default now(),
  unique (post_id, reporter_id)
);

create table if not exists public.community_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create index if not exists community_posts_created_idx on public.community_posts (created_at desc);
create index if not exists community_posts_user_idx on public.community_posts (user_id, created_at desc);
create index if not exists community_comments_post_idx on public.community_comments (post_id, created_at);
create index if not exists community_reports_status_idx on public.community_reports (status, created_at desc);

alter table public.community_moderators enable row level security;
alter table public.community_suspensions enable row level security;
alter table public.community_posts enable row level security;
alter table public.community_comments enable row level security;
alter table public.community_reactions enable row level security;
alter table public.community_reports enable row level security;
alter table public.community_blocks enable row level security;

revoke all on function public.is_community_moderator() from public;
revoke all on function public.is_community_suspended() from public;
grant execute on function public.is_community_moderator() to authenticated;
grant execute on function public.is_community_suspended() to authenticated;

create policy "Members can read their own moderator role"
  on public.community_moderators for select to authenticated
  using (user_id = auth.uid() or public.is_community_moderator());
create policy "Moderators can grant moderator roles"
  on public.community_moderators for insert to authenticated
  with check (public.is_community_moderator());
create policy "Moderators can revoke moderator roles"
  on public.community_moderators for delete to authenticated
  using (public.is_community_moderator());

create policy "Moderators can manage suspensions"
  on public.community_suspensions for all to authenticated
  using (public.is_community_moderator())
  with check (public.is_community_moderator());

create policy "Members see published posts and moderators see all"
  on public.community_posts for select to authenticated
  using (
    public.is_community_moderator()
    or (
      status = 'published'
      and not exists (
        select 1 from public.community_blocks
        where (blocker_id = auth.uid() and blocked_id = user_id)
           or (blocker_id = user_id and blocked_id = auth.uid())
      )
    )
  );
create policy "Members create their own posts"
  on public.community_posts for insert to authenticated
  with check (
    user_id = auth.uid()
    and username = coalesce(nullif(auth.jwt() -> 'user_metadata' ->> 'username', ''), split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1), 'Athlete')
    and status = 'published'
    and not public.is_community_suspended()
  );
create policy "Authors and moderators update posts"
  on public.community_posts for update to authenticated
  using ((user_id = auth.uid() and status = 'published') or public.is_community_moderator())
  with check (
    public.is_community_moderator()
    or (
      user_id = auth.uid()
      and username = coalesce(nullif(auth.jwt() -> 'user_metadata' ->> 'username', ''), split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1), 'Athlete')
      and status = 'published'
    )
  );
create policy "Authors and moderators delete posts"
  on public.community_posts for delete to authenticated
  using (user_id = auth.uid() or public.is_community_moderator());

create policy "Members read comments on visible posts"
  on public.community_comments for select to authenticated
  using (public.is_community_moderator() or exists (
    select 1 from public.community_posts p
    where p.id = post_id and p.status = 'published'
  ));
create policy "Members comment on visible posts"
  on public.community_comments for insert to authenticated
  with check (
    user_id = auth.uid()
    and username = coalesce(nullif(auth.jwt() -> 'user_metadata' ->> 'username', ''), split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1), 'Athlete')
    and not public.is_community_suspended()
    and exists (select 1 from public.community_posts p where p.id = post_id and p.status = 'published')
  );
create policy "Authors and moderators delete comments"
  on public.community_comments for delete to authenticated
  using (user_id = auth.uid() or public.is_community_moderator());

create policy "Members read reactions on visible posts"
  on public.community_reactions for select to authenticated
  using (public.is_community_moderator() or exists (
    select 1 from public.community_posts p
    where p.id = post_id and p.status = 'published'
  ));
create policy "Members react to visible posts"
  on public.community_reactions for insert to authenticated
  with check (
    user_id = auth.uid()
    and not public.is_community_suspended()
    and exists (select 1 from public.community_posts p where p.id = post_id and p.status = 'published')
  );
create policy "Members remove their own reactions"
  on public.community_reactions for delete to authenticated
  using (user_id = auth.uid());

create policy "Members report visible posts"
  on public.community_reports for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and exists (select 1 from public.community_posts p where p.id = post_id and p.status = 'published')
  );
create policy "Reporters and moderators can read reports"
  on public.community_reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_community_moderator());
create policy "Moderators review reports"
  on public.community_reports for update to authenticated
  using (public.is_community_moderator())
  with check (public.is_community_moderator());

create policy "Members manage their own blocks"
  on public.community_blocks for all to authenticated
  using (blocker_id = auth.uid())
  with check (blocker_id = auth.uid() and blocked_id <> auth.uid());

-- Replace username comparisons in RLS policies with ownership checks.
-- User metadata is only used to populate the display label, never to grant access.

create or replace function public.set_community_display_name()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    -- Keep the original author's display name when posts are edited or moderated.
    new.username := old.username;
  else
    new.username := coalesce(
      nullif(auth.jwt() -> 'user_metadata' ->> 'username', ''),
      nullif(split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1), ''),
      'Athlete'
    );
  end if;
  return new;
end;
$$;

revoke all on function public.set_community_display_name() from public;
grant execute on function public.set_community_display_name() to authenticated;

drop trigger if exists community_posts_display_name on public.community_posts;
create trigger community_posts_display_name
  before insert or update on public.community_posts
  for each row execute function public.set_community_display_name();

drop trigger if exists community_comments_display_name on public.community_comments;
create trigger community_comments_display_name
  before insert or update on public.community_comments
  for each row execute function public.set_community_display_name();

drop policy if exists "Members create their own posts" on public.community_posts;
create policy "Members create their own posts"
  on public.community_posts for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'published'
    and not public.is_community_suspended()
  );

drop policy if exists "Authors and moderators update posts" on public.community_posts;
create policy "Authors and moderators update posts"
  on public.community_posts for update to authenticated
  using ((user_id = auth.uid() and status = 'published') or public.is_community_moderator())
  with check (
    public.is_community_moderator()
    or (user_id = auth.uid() and status = 'published')
  );

drop policy if exists "Members comment on visible posts" on public.community_comments;
create policy "Members comment on visible posts"
  on public.community_comments for insert to authenticated
  with check (
    user_id = auth.uid()
    and not public.is_community_suspended()
    and exists (
      select 1 from public.community_posts p
      where p.id = post_id and p.status = 'published'
    )
  );


-- The RLS policies decide which rows members may touch. These SQL grants
-- allow the authenticated app role to reach the tables at all.
revoke all on table
  public.community_moderators,
  public.community_suspensions,
  public.community_posts,
  public.community_comments,
  public.community_reactions,
  public.community_reports,
  public.community_blocks
from anon, authenticated;

grant select, insert, delete on table public.community_moderators to authenticated;
grant select, insert, update, delete on table public.community_suspensions to authenticated;
grant select, insert, update, delete on table public.community_posts to authenticated;
grant select, insert, delete on table public.community_comments to authenticated;
grant select, insert, delete on table public.community_reactions to authenticated;
grant select, insert, update on table public.community_reports to authenticated;
grant select, insert, delete on table public.community_blocks to authenticated;

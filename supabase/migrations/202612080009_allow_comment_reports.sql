-- Reports can now target either a post or a reply.
alter table public.community_reports alter column post_id drop not null;
alter table public.community_reports
  add column if not exists comment_id uuid references public.community_comments(id) on delete cascade;

alter table public.community_reports
  drop constraint if exists community_reports_target_check;
alter table public.community_reports
  add constraint community_reports_target_check
  check ((post_id is not null) <> (comment_id is not null));

create unique index if not exists community_comment_reports_reporter_idx
  on public.community_reports (comment_id, reporter_id)
  where comment_id is not null;

drop policy if exists "Members report visible posts" on public.community_reports;
drop policy if exists "Members report visible community content" on public.community_reports;
create policy "Members report visible community content"
  on public.community_reports for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and not public.is_community_banned()
    and (
      (
        comment_id is null
        and post_id is not null
        and exists (
          select 1 from public.community_posts p
          where p.id = post_id and p.status = 'published'
        )
      )
      or (
        comment_id is not null
        and post_id is null
        and exists (
          select 1
          from public.community_comments c
          join public.community_posts p on p.id = c.post_id
          where c.id = comment_id and p.status = 'published'
        )
      )
    )
  );

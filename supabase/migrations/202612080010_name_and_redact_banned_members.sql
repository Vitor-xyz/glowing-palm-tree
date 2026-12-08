-- Keep a display name with moderator bans and remove the banned member's existing community text.
alter table public.community_bans
  add column if not exists username text not null default '';

update public.community_bans b
set username = coalesce(
  nullif(btrim(b.username), ''),
  (select p.username from public.community_posts p where p.user_id = b.user_id order by p.created_at desc limit 1),
  (select c.username from public.community_comments c where c.user_id = b.user_id order by c.created_at desc limit 1),
  'Member ' || left(b.user_id::text, 8)
)
where nullif(btrim(b.username), '') is null;

create or replace function public.redact_banned_community_messages()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.community_posts
  set body = '(message deleted due to ban)'
  where user_id = new.user_id
    and body <> '(message deleted due to ban)';

  update public.community_comments
  set body = '(message deleted due to ban)'
  where user_id = new.user_id
    and body <> '(message deleted due to ban)';

  return new;
end;
$$;

revoke all on function public.redact_banned_community_messages() from public, anon, authenticated;

drop trigger if exists redact_banned_community_messages on public.community_bans;
create trigger redact_banned_community_messages
  after insert on public.community_bans
  for each row execute function public.redact_banned_community_messages();

-- Apply the same visible redaction to members who were already banned.
update public.community_posts
set body = '(message deleted due to ban)'
where user_id in (select user_id from public.community_bans)
  and body <> '(message deleted due to ban)';

update public.community_comments
set body = '(message deleted due to ban)'
where user_id in (select user_id from public.community_bans)
  and body <> '(message deleted due to ban)';

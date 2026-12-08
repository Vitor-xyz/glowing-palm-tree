-- Store a safe, user-facing name with each member block so settings can identify entries.
alter table public.community_blocks
  add column if not exists username text not null default '';

update public.community_blocks b
set username = coalesce(
  nullif(btrim(b.username), ''),
  (select p.username from public.community_posts p where p.user_id = b.blocked_id order by p.created_at desc limit 1),
  (select c.username from public.community_comments c where c.user_id = b.blocked_id order by c.created_at desc limit 1),
  'Member ' || left(b.blocked_id::text, 8)
)
where nullif(btrim(b.username), '') is null;

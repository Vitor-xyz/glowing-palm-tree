create table if not exists public.training_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  type text not null check (type in ('Run', 'Ride', 'Walk', 'Strength', 'Meal')),
  title text not null check (length(trim(title)) > 0),
  entry_date date not null default current_date,
  entry_time time,
  detail text not null default '',
  duration_minutes integer not null default 0 check (duration_minutes >= 0),
  distance_km numeric(8, 2) not null default 0 check (distance_km >= 0),
  calories integer not null default 0 check (calories >= 0),
  protein numeric(8, 1) not null default 0 check (protein >= 0),
  carbs numeric(8, 1) not null default 0 check (carbs >= 0),
  fat numeric(8, 1) not null default 0 check (fat >= 0),
  exercises integer not null default 0 check (exercises >= 0),
  created_at timestamptz not null default now()
);

create index if not exists training_entries_owner_date_idx
  on public.training_entries (user_id, entry_date desc, entry_time desc);

alter table public.training_entries enable row level security;

revoke all on table public.training_entries from anon, authenticated;
grant select, insert, update, delete on table public.training_entries to authenticated;

create policy "Users read their own training entries"
  on public.training_entries for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users add their own training entries"
  on public.training_entries for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users update their own training entries"
  on public.training_entries for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users delete their own training entries"
  on public.training_entries for delete to authenticated
  using ((select auth.uid()) = user_id);
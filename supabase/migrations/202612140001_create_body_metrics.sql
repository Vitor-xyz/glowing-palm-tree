create table if not exists public.body_metrics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  measured_on date not null default current_date,
  weight_kg numeric(6,2) not null check (weight_kg > 0 and weight_kg <= 1000),
  note text not null default '' check (char_length(note) <= 240),
  created_at timestamptz not null default now()
);

create index if not exists body_metrics_user_date_idx
  on public.body_metrics (user_id, measured_on desc, created_at desc);

alter table public.body_metrics enable row level security;

-- Safe to rerun if a previous attempt already created any of these policies.
drop policy if exists "Members read their own body metrics" on public.body_metrics;
drop policy if exists "Members add their own body metrics" on public.body_metrics;
drop policy if exists "Members update their own body metrics" on public.body_metrics;
drop policy if exists "Members delete their own body metrics" on public.body_metrics;

create policy "Members read their own body metrics"
  on public.body_metrics for select to authenticated using (auth.uid() = user_id);
create policy "Members add their own body metrics"
  on public.body_metrics for insert to authenticated with check (auth.uid() = user_id);
create policy "Members update their own body metrics"
  on public.body_metrics for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Members delete their own body metrics"
  on public.body_metrics for delete to authenticated using (auth.uid() = user_id);

grant select, insert, update, delete on public.body_metrics to authenticated;
